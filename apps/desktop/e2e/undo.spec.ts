import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";
import { zoteroMarks } from "./zotero-marks";

const command = process.platform === "darwin" ? "Meta" : "Control";
const undoKeys = `${command}+KeyZ`;
const redoKeys = `${command}+Shift+KeyZ`;

const sample = (): string => join(test.info().project.testDir, "fixtures/sample-paper.pdf");
const exportFile = (): string => resolve(test.info().project.testDir, "../../../packages/importer/test/fixtures/zotero/library.json");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function reviewLibrary(prefix: string): string {
  const userDataDir = mkdtempSync(join(tmpdir(), prefix));
  copyFileSync(join(test.info().project.testDir, "fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
  return userDataDir;
}

function menuItem(app: ElectronApplication, id: "library-undo" | "library-redo"): Promise<{ readonly label: string; readonly enabled: boolean } | null> {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    return item === undefined || item === null ? null : { label: item.label, enabled: item.enabled };
  }, id);
}

async function highlightLine(window: Page, text: string): Promise<void> {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: text }).first();
  await expect(line).toBeVisible({ timeout: 30_000 });
  const tool = reader.locator(".toolbar-button.highlight");
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  await expect(tool).toHaveClass(/\bactive\b/);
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

test("brings a deleted annotation back with Ctrl+Z and removes it again with Ctrl+Shift+Z", async () => {
  const { app, window } = await launch(mkdtempSync(join(tmpdir(), "kowhai-undo-annotation-")));
  await window.getByTestId("open-pdf").setInputFiles(sample());
  const events = window.getByTestId("annotation-event");
  await highlightLine(window, "People and agents read");
  await expect(events).toHaveCount(1);

  await events.first().getByTestId("annotation-delete").click();
  await expect(events).toHaveCount(0);
  await expect(window.getByTestId("toast-message")).toHaveText("已刪除註記");
  await expect(window.getByTestId("toast-undo")).toBeVisible();
  await expect(window.getByTestId("toast-region")).toHaveAttribute("role", "status");
  await expect.poll(() => menuItem(app, "library-undo")).toEqual({ label: "復原「刪除註記」", enabled: true });

  await window.keyboard.press(undoKeys);
  await expect(events).toHaveCount(1);
  await expect(events.first()).toContainText("People and agents read");
  await expect.poll(async () => (await zoteroMarks(window)).length, { timeout: 30_000 }).toBe(1);
  await expect(window.getByTestId("toast-message")).toHaveText("已復原：刪除註記");
  await expect(window.getByTestId("toast-redo")).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("undo-annotation-back.png") });

  await window.keyboard.press(redoKeys);
  await expect(events).toHaveCount(0);
  await expect(window.getByTestId("toast-message")).toHaveText("已重做：刪除註記");

  await window.getByTestId("toast-undo").click();
  await expect(events).toHaveCount(1);
  await app.close();
});

test("puts a confirmed claim back to waiting, from the keys, the toast and the 編輯 menu", async () => {
  const { app, window } = await launch(reviewLibrary("kowhai-undo-review-"));
  await window.getByTestId("nav-tasks").click();
  await expect(window.getByTestId("review-count")).toHaveText("4 個待確認");
  const first = window.getByTestId("review-claim").first();
  const id = await first.getAttribute("data-claim-id");
  const claim = window.locator(`[data-testid="review-claim"][data-claim-id="${id ?? ""}"]`);

  await claim.getByTestId("review-confirm").click();
  await expect(claim).toHaveAttribute("data-state", "verified");
  await expect(window.getByTestId("review-count")).toHaveText("3 個待確認");
  await expect(window.getByTestId("toast-message")).toHaveText("已確認論點");

  await window.keyboard.press(undoKeys);
  await expect(claim).toHaveAttribute("data-state", "pending");
  await expect(window.getByTestId("review-count")).toHaveText("4 個待確認");
  await expect.poll(() => menuItem(app, "library-redo")).toEqual({ label: "重做「確認論點」", enabled: true });

  await window.getByTestId("toast-redo").click();
  await expect(claim).toHaveAttribute("data-state", "verified");
  await window.getByTestId("toast-undo").click();
  await expect(claim).toHaveAttribute("data-state", "pending");

  await claim.getByTestId("review-confirm").click();
  await expect(claim).toHaveAttribute("data-state", "verified");
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById("library-undo")?.click();
  });
  await expect(claim).toHaveAttribute("data-state", "pending");
  await window.screenshot({ path: test.info().outputPath("undo-review.png") });
  await app.close();
});

test("leaves Ctrl+Z to a text field while typing in it", async () => {
  const { app, window } = await launch(reviewLibrary("kowhai-undo-typing-"));
  await window.getByTestId("nav-tasks").click();
  const claims = window.getByTestId("review-claim");
  await expect(claims).toHaveCount(4);
  const [firstId, secondId] = await Promise.all([claims.nth(0).getAttribute("data-claim-id"), claims.nth(1).getAttribute("data-claim-id")]);
  const confirmed = window.locator(`[data-testid="review-claim"][data-claim-id="${firstId ?? ""}"]`);
  const other = window.locator(`[data-testid="review-claim"][data-claim-id="${secondId ?? ""}"]`);
  await confirmed.getByTestId("review-confirm").click();
  await expect(confirmed).toHaveAttribute("data-state", "verified");

  await other.getByTestId("review-reject").click();
  const reason = other.getByTestId("review-reject-reason");
  await reason.click();
  await window.keyboard.type("not in the paper");
  await window.keyboard.press(undoKeys);
  await expect(reason).not.toHaveValue("not in the paper");
  await expect(confirmed).toHaveAttribute("data-state", "verified");
  await expect(window.getByTestId("review-count")).toHaveText("3 個待確認");
  await app.close();
});

test("takes back a whole import for ten seconds after it finishes, then no longer offers it", async () => {
  const { app, window } = await launch(mkdtempSync(join(tmpdir(), "kowhai-undo-import-")));
  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");
  await expect(window.getByTestId("toast-message")).toHaveText("已匯入 20 篇論文");
  await window.getByTestId("toast-undo").click();
  await expect(window.getByTestId("toast-message")).toHaveText("已復原：匯入 20 篇論文");

  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");
  await expect.poll(() => menuItem(app, "library-undo")).toEqual({ label: "復原「匯入 20 篇論文」", enabled: true });
  await expect.poll(() => menuItem(app, "library-undo"), { timeout: 20_000 }).toEqual({ label: "復原", enabled: false });
  await window.getByTestId("import-open-library").click();
  await window.keyboard.press(undoKeys);
  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 0 篇，20 篇已在書庫");
  await app.close();
});
