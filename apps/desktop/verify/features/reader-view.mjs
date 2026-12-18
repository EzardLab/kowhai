import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const eightPages = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const sample = join(appDir, "e2e/fixtures/sample-paper.pdf");
const sampleLine = "People and agents read";

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir, file) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(file);
  await window.getByTestId("open-pdf-name").waitFor({ state: "visible", timeout: 15_000 });
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  const viewer = reader.frameLocator('iframe[src*="viewer.html"]');
  await viewer.locator(".textLayer span").first().waitFor({ state: "visible", timeout: 30_000 });
  return { app, window, reader, viewer };
}

async function spreadsPage(evidence, shots) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-view-"));
  let opened;
  try {
    opened = await launch(userDataDir, eightPages);
    const { window, reader, viewer } = opened;
    const single = window.getByTestId("reader-spread-single");
    const double = window.getByTestId("reader-spread-double");
    const startsSingle = await waitFor(async () => (await single.getAttribute("aria-pressed")) === "true");
    await double.click();
    const barDouble = await waitFor(async () => (await double.getAttribute("aria-pressed")) === "true" && (await viewer.locator(".spread").count()) > 0);
    shots.push(await evidence.screenshot(window, "reader-view-double.png"));

    await viewer.locator(".page").first().click({ button: "right" });
    const menu = reader.locator(".context-menu");
    const menuShown = await waitFor(() => menu.isVisible());
    const labels = menuShown ? await menu.locator(".row").allTextContents().catch(() => []) : [];
    const menuText = (await menu.textContent().catch(() => "")) ?? "";
    shots.push(await evidence.screenshot(window, "reader-view-menu.png"));
    await menu.getByText("單頁", { exact: true }).click();
    const backToSingle = await waitFor(async () => (await single.getAttribute("aria-pressed")) === "true" && (await viewer.locator(".spread").count()) === 0);

    await window.getByTestId("reader-view-more").click();
    const optionsShown = await waitFor(() => reader.getByText("Spreads", { exact: true }).isVisible());
    shots.push(await evidence.screenshot(window, "reader-view-options.png"));
    const errors = await window.getByTestId("reader-error").count();
    return [
      { name: "the reader bar shows 單頁 pressed once the PDF opens", pass: startsSingle },
      { name: "雙頁 in the reader bar shows two pages side by side", pass: barDouble },
      {
        name: "right-clicking a page opens a menu with zoom, spreads, scrolling and split view",
        pass: menuShown && ["放大", "雙頁", "垂直捲動", "左右分割畫面", "更多檢視選項…"].every((label) => menuText.includes(label)),
        actual: labels.length > 0 ? labels : menuText,
      },
      { name: "單頁 in that menu goes back to one page", pass: backToSingle },
      { name: "更多檢視 opens the reader's own view options", pass: optionsShown },
      { name: "no reader error is shown", pass: errors === 0, actual: errors },
    ];
  } finally {
    await opened?.app.close().catch(() => opened.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function annotationMenu(evidence, shots) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-view-annotation-"));
  let opened;
  try {
    opened = await launch(userDataDir, sample);
    const { window, reader, viewer } = opened;
    const line = viewer.locator(".textLayer span", { hasText: sampleLine }).first();
    const tool = reader.locator(".toolbar-button.highlight");
    await tool.click();
    const box = await line.boundingBox();
    if (box === null) {
      return [{ name: "the sample line is on screen", pass: false }];
    }
    const middle = box.y + box.height / 2;
    await window.mouse.move(box.x + 1, middle);
    await window.mouse.down();
    await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
    await window.mouse.up();
    const events = window.getByTestId("annotation-event");
    const highlighted = await waitFor(async () => (await events.count()) === 1);
    await tool.click();

    await window.mouse.click(box.x + box.width / 2, middle, { button: "right" });
    const menu = reader.locator(".context-menu");
    const menuShown = await waitFor(() => menu.isVisible());
    const menuText = (await menu.textContent().catch(() => "")) ?? "";
    shots.push(await evidence.screenshot(window, "reader-view-annotation-menu.png"));
    window.once("dialog", (dialog) => {
      void dialog.accept();
    });
    await menu.getByText("Delete", { exact: true }).click();
    const deleted = await waitFor(async () => (await events.count()) === 0);
    const errors = await window.getByTestId("reader-error").count();
    return [
      { name: "a highlight drawn on the sample line is saved", pass: highlighted },
      {
        name: "right-clicking the highlight opens its own actions, not the view menu",
        pass: menuShown && menuText.includes("Delete") && !menuText.includes("單頁"),
        actual: menuText,
      },
      { name: "Delete from that menu removes its card", pass: deleted },
      { name: "no reader error is shown after the delete", pass: errors === 0, actual: errors },
    ];
  } finally {
    await opened?.app.close().catch(() => opened.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export async function readerViewFeature({ evidence }) {
  const shots = [];
  const checks = [...(await spreadsPage(evidence, shots)), ...(await annotationMenu(evidence, shots))];
  return { checks, screenshots: shots };
}
