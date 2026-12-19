import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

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

async function resize(app, window, width, height) {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
  return waitFor(async () => (await window.evaluate(() => globalThis.innerWidth)) === width);
}

async function launch(userDataDir, width, height) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false));
  const sized = await resize(app, window, width, height);
  return { app, window, sized };
}

const reader = (window) => window.frameLocator('[data-testid="reader-frame"]');

async function open(window) {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(paperFile);
  return paperShown(window);
}

function paperShown(window) {
  return waitFor(() => reader(window).frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(), 30_000);
}

async function pdfWidth(window) {
  const box = await reader(window).locator('iframe[src*="viewer.html"]').boundingBox();
  return box === null ? 0 : Math.round(box.width);
}

async function toolbarOverflow(window) {
  const frame = window.frames().find((each) => each.url().includes("reader.html"));
  return frame === undefined
    ? -1
    : frame.evaluate(() => {
        const doc = globalThis.document;
        const bar = doc.querySelector(".toolbar");
        const barOverflow = bar === null ? -1 : bar.scrollWidth - bar.clientWidth;
        return Math.max(barOverflow, doc.documentElement.scrollWidth - doc.documentElement.clientWidth);
      });
}

const shortcutKey = process.platform === "darwin" ? "Meta+Shift+KeyF" : "Control+Shift+KeyF";

export async function readerReadingModeFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-reading-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir, 1440, 900);
    const opened = current.sized && (await open(current.window));
    const navAtStart = await current.window.getByTestId("app-nav").isVisible();
    const wideShare = (await pdfWidth(current.window)) / 1440;
    shots.push(await evidence.screenshot(current.window, "reading-1440-default.png"));

    await current.window.getByTestId("reader-reading-mode").click();
    const navHidden = await waitFor(async () => !(await current.window.getByTestId("app-nav").isVisible()));
    const pressed = (await current.window.getByTestId("reader-reading-mode").getAttribute("aria-pressed")) === "true";
    const readingShare = (await pdfWidth(current.window)) / 1440;
    shots.push(await evidence.screenshot(current.window, "reading-1440-reading-mode.png"));

    await reader(current.window).frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().click();
    await current.window.keyboard.press(shortcutKey);
    const shortcutFromPdf = await waitFor(() => current.window.getByTestId("app-nav").isVisible());
    await current.window.keyboard.press(shortcutKey);
    const shortcutAgain = await waitFor(async () => !(await current.window.getByTestId("app-nav").isVisible()));
    await current.app.close();

    current = await launch(userDataDir, 1440, 900);
    const reopened = current.sized && (await paperShown(current.window));
    const kept = await waitFor(async () => !(await current.window.getByTestId("app-nav").isVisible()));
    await current.window.getByTestId("reader-reading-mode").click();
    const navBack = await waitFor(() => current.window.getByTestId("app-nav").isVisible());

    const narrowed = await resize(current.app, current.window, 1000, 760);
    const narrowNavKept = await waitFor(() => current.window.getByTestId("app-nav").isVisible());
    const narrowPanelHidden = await waitFor(async () => !(await current.window.getByTestId("reader-panel").isVisible()));
    const narrowShare = (await pdfWidth(current.window)) / 1000;
    const narrowFits = await waitFor(async () => (await toolbarOverflow(current.window)) === 0);
    shots.push(await evidence.screenshot(current.window, "reading-1000-narrow.png"));
    const beforePanel = await pdfWidth(current.window);
    await current.window.getByTestId("reader-panel-toggle").click();
    const panelFloats =
      (await waitFor(() => current.window.getByTestId("reader-panel").isVisible())) &&
      (await current.window.getByTestId("reader-panel").getAttribute("data-floats")) === "true" &&
      Math.abs((await pdfWidth(current.window)) - beforePanel) < 2;
    shots.push(await evidence.screenshot(current.window, "reading-1000-panel.png"));
    await current.window.getByTestId("reader-reading-mode").click();
    const narrowNavHidden = await waitFor(async () => !(await current.window.getByTestId("app-nav").isVisible()));
    await current.window.getByTestId("reader-reading-mode").click();
    const narrowNavBack = await waitFor(() => current.window.getByTestId("app-nav").isVisible());
    const errors = await current.window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "at 1440 px the PDF gets over 60% of the window with the 標註 panel open and zotero/reader's sidebar closed", pass: opened && navAtStart && wideShare > 0.6, actual: { wideShare } },
        { name: "閱讀模式 hides the app nav and the PDF gets over 75% of a 1440 px window", pass: navHidden && pressed && readingShare > 0.75, actual: { readingShare } },
        { name: "the reading mode shortcut works while the PDF has focus, both ways", pass: shortcutFromPdf && shortcutAgain, actual: { shortcutKey } },
        { name: "reading mode is kept after a restart and one click turns it off", pass: reopened && kept && navBack },
        { name: "at 1000 px the icon rail stays, the panel hides by itself and the reader toolbar fits", pass: narrowed && narrowNavKept && narrowPanelHidden && narrowFits && narrowShare > 0.9, actual: { narrowShare, narrowFits } },
        { name: "at 1000 px 顯示標註欄 opens the panel over the PDF without shrinking the page, and 閱讀模式 hides the icon rail and brings it back", pass: panelFloats && narrowNavHidden && narrowNavBack },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
