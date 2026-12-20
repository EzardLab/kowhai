import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";
import { zoteroMarks } from "../zotero-marks.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const sampleFile = join(appDir, "e2e/fixtures/sample-paper.pdf");
const reviewFixture = join(appDir, "e2e/fixtures/review-library.kowhai");
const command = process.platform === "darwin" ? "Meta" : "Control";

async function waitFor(probe, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir) {
  const env = { ...process.env };
  delete env["KOWHAI_SYNC_FOLDER"];
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

function menuItem(app, id) {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    return item ? { label: item.label, enabled: item.enabled } : null;
  }, id);
}

async function highlight(window, text) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: text }).first();
  await line.waitFor({ state: "visible", timeout: 30_000 });
  const tool = reader.locator(".toolbar-button.highlight");
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  const box = await line.boundingBox();
  if (box === null) {
    throw new Error(`The line "${text}" has no position on screen`);
  }
  const middle = box.y + box.height / 2;
  await window.mouse.move(box.x + 1, middle);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
  await window.mouse.up();
}

const toastText = (window) => window.getByTestId("toast-message").textContent({ timeout: 2_000 });

async function annotationSteps(evidence, shots) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-undo-marks-"));
  let app;
  try {
    const launched = await launch(userDataDir);
    app = launched.app;
    const { window } = launched;
    const events = window.getByTestId("annotation-event");
    await window.getByTestId("open-pdf").setInputFiles(sampleFile);
    await highlight(window, "People and agents read");
    const added = await waitFor(async () => (await events.count()) === 1);
    await events.first().getByTestId("annotation-delete").click();
    const deleted = await waitFor(async () => (await events.count()) === 0 && (await toastText(window)) === "已刪除註記");
    const deletedMenu = await menuItem(app, "library-undo");
    shots.push(await evidence.screenshot(window, "undo-deleted-toast.png"));
    await window.keyboard.press(`${command}+KeyZ`);
    const back = await waitFor(async () => (await events.count()) === 1 && (await zoteroMarks(window)).length === 1);
    const undoneToast = await toastText(window).catch(() => null);
    shots.push(await evidence.screenshot(window, "undo-annotation-back.png"));
    await window.keyboard.press(`${command}+Shift+KeyZ`);
    const gone = await waitFor(async () => (await events.count()) === 0);
    const redoneToast = await toastText(window).catch(() => null);
    return [
      { name: "a highlight was made and deleted, with the toast 已刪除註記", pass: added && deleted, actual: { added, deleted } },
      { name: "the 編輯 menu offers 復原「刪除註記」", pass: deletedMenu?.label === "復原「刪除註記」" && deletedMenu.enabled, actual: deletedMenu },
      { name: "Ctrl+Z brings the annotation back in the list and in the PDF", pass: back && undoneToast === "已復原：刪除註記", actual: { back, undoneToast } },
      { name: "Ctrl+Shift+Z deletes it again", pass: gone && redoneToast === "已重做：刪除註記", actual: { gone, redoneToast } },
    ];
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function reviewSteps(evidence, shots) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-undo-review-"));
  await copyFile(reviewFixture, join(userDataDir, "library.kowhai"));
  let app;
  try {
    const launched = await launch(userDataDir);
    app = launched.app;
    const { window } = launched;
    await window.getByTestId("nav-tasks").click();
    const claim = window.getByTestId("review-claim").first();
    await claim.waitFor({ state: "visible", timeout: 15_000 });
    const id = await claim.getAttribute("data-claim-id");
    const card = window.locator(`[data-testid="review-claim"][data-claim-id="${id}"]`);
    const count = () => window.getByTestId("review-count").textContent();
    await card.getByTestId("review-confirm").click();
    const confirmed = await waitFor(async () => (await card.getAttribute("data-state")) === "verified" && (await toastText(window)) === "已確認論點");
    shots.push(await evidence.screenshot(window, "undo-confirm-toast.png"));
    await window.getByTestId("toast-undo").click();
    const waiting = await waitFor(async () => (await card.getAttribute("data-state")) === "pending" && (await count()) === "4 個待確認");
    const redoMenu = await menuItem(app, "library-redo");
    shots.push(await evidence.screenshot(window, "undo-claim-waiting.png"));

    await card.getByTestId("review-confirm").click();
    await waitFor(async () => (await card.getAttribute("data-state")) === "verified");
    const other = window.getByTestId("review-claim").filter({ has: window.locator('[data-testid="review-reject"]') }).first();
    await other.getByTestId("review-reject").click();
    const reason = other.getByTestId("review-reject-reason");
    await reason.click();
    await window.keyboard.type("typed text");
    await window.keyboard.press(`${command}+KeyZ`);
    const fieldUndo = await waitFor(async () => (await reason.inputValue()) !== "typed text");
    const stillConfirmed = (await card.getAttribute("data-state")) === "verified";
    return [
      { name: "confirming a claim shows 已確認論點 with 復原", pass: confirmed, actual: confirmed },
      { name: "復原 in the toast puts the claim back to waiting (待確認)", pass: waiting, actual: { waiting, count: await count() } },
      { name: "the 編輯 menu then offers 重做「確認論點」", pass: redoMenu?.label === "重做「確認論點」" && redoMenu.enabled, actual: redoMenu },
      { name: "Ctrl+Z in a text field undoes the typing, not the library", pass: fieldUndo && stillConfirmed, actual: { fieldUndo, stillConfirmed } },
    ];
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export async function undoFeature({ evidence }) {
  const shots = [];
  const checks = [...(await annotationSteps(evidence, shots)), ...(await reviewSteps(evidence, shots))];
  return { checks, screenshots: shots };
}
