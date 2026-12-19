import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from "@playwright/test";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await window.getByTestId("nav-tasks").click();
  await expect(window.getByTestId("tasks-screen")).toBeVisible();
  return { app, window };
}

async function claimCard(window: Page, text: string): Promise<(page: Page) => Locator> {
  const id = await window.getByTestId("review-claim").filter({ hasText: text }).getAttribute("data-claim-id");
  if (id === null) {
    throw new Error(`No claim says ${text}`);
  }
  return (page) => page.locator(`[data-testid="review-claim"][data-claim-id="${id}"]`);
}

test("opens on every task when nothing waits", async () => {
  const { app, window } = await launch(mkdtempSync(join(tmpdir(), "kowhai-review-empty-")));
  await expect(window.getByTestId("tasks-empty")).toBeVisible();
  await app.close();
});

test("confirms, edits and rejects agent claims, and keeps the result after a restart", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-review-"));
  copyFileSync(join(test.info().project.testDir, "fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));

  const first = await launch(userDataDir);
  const { window } = first;
  await expect(window.getByTestId("review-title")).toHaveText("Attention Is All You Need");
  await expect(window.getByTestId("review-count")).toHaveText("4 個待確認");
  await expect(window.getByTestId("review-claim")).toHaveCount(4);
  await expect(window.getByTestId("review-quote-note")).toHaveCount(2);
  await expect(window.getByTestId("review-page")).toHaveText(["第 2 頁", "第 5 頁", "第 8 頁", "第 8 頁"]);
  await expect(window.getByTestId("nav-count-tasks")).toHaveText("4");
  const transformer = await claimCard(window, "Transformer 只用注意力機制");
  const bleu = await claimCard(window, "28.4 BLEU");
  const training = await claimCard(window, "P100");
  const heads = await claimCard(window, "多頭注意力");
  await expect(transformer(window).getByTestId("review-quote-exact")).toContainText("based solely on attention mechanisms");
  await expect(training(window).getByTestId("review-quote")).toHaveAttribute("data-check", "not-found");
  await expect(training(window).getByTestId("review-quote-note")).toContainText("找不到");

  await expect(transformer(window)).toHaveAttribute("data-selected", "true");
  await transformer(window).getByTestId("review-confirm").click();
  await expect(transformer(window)).toHaveAttribute("data-state", "verified");
  await expect(window.getByTestId("review-count")).toHaveText("3 個待確認");
  await expect(window.getByTestId("nav-count-tasks")).toHaveText("3");
  await expect(heads(window)).toHaveAttribute("data-selected", "true");

  await bleu(window).getByTestId("review-edit").click();
  await bleu(window).getByTestId("review-edit-text").fill("在 WMT 2014 英德翻譯拿到 28.4 BLEU。");
  await bleu(window).getByTestId("review-edit-save").click();
  await expect(bleu(window)).toHaveAttribute("data-state", "verified");
  await expect(bleu(window).getByTestId("review-original")).toContainText("WMT 2014 英德翻譯達到 28.4 BLEU");

  await training(window).getByTestId("review-reject").click();
  await expect(training(window).getByTestId("review-reject-save")).toBeDisabled();
  await training(window).getByTestId("review-reject-reason").fill("原文找不到這句");
  await training(window).getByTestId("review-reject-save").click();
  await expect(training(window)).toHaveAttribute("data-state", "rejected");
  await expect(window.getByTestId("review-count")).toHaveText("1 個待確認");
  await window.screenshot({ path: test.info().outputPath("review-claims.png") });
  await first.app.close();

  const again = await launch(userDataDir);
  await expect(again.window.getByTestId("review-count")).toHaveText("1 個待確認");
  await expect(bleu(again.window).getByTestId("review-claim-text")).toHaveText("在 WMT 2014 英德翻譯拿到 28.4 BLEU。");
  await expect(training(again.window).getByTestId("review-reason")).toHaveText("退回原因：原文找不到這句");
  await again.app.close();
});

test("reviews claims with the keyboard, rejects with a ready reason and opens the claim's page in the reader", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-review-keys-"));
  copyFileSync(join(test.info().project.testDir, "fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
  const { app, window } = await launch(userDataDir);
  const transformer = await claimCard(window, "Transformer 只用注意力機制");
  const heads = await claimCard(window, "多頭注意力");
  await expect(transformer(window)).toHaveAttribute("data-selected", "true");

  await window.keyboard.press("Enter");
  await expect(transformer(window)).toHaveAttribute("data-state", "pending");
  await window.keyboard.press("ArrowDown");
  await expect(heads(window)).toHaveAttribute("data-selected", "true");
  await window.keyboard.press("ArrowUp");
  await expect(transformer(window)).toBeFocused();
  await window.keyboard.press("Enter");
  await expect(transformer(window)).toHaveAttribute("data-state", "verified");
  await expect(heads(window)).toHaveAttribute("data-selected", "true");

  await window.keyboard.press("r");
  await expect(heads(window).getByTestId("review-reject-reason")).toBeFocused();
  await expect(heads(window).getByTestId("review-reject-reason")).toHaveValue("");
  await heads(window).getByTestId("review-reject-quick").filter({ hasText: "不重要" }).click();
  await expect(heads(window)).toHaveAttribute("data-state", "rejected");
  await expect(heads(window).getByTestId("review-reason")).toHaveText("退回原因：不重要");

  await window.getByTestId("review-open-page").first().click();
  await expect(window.getByTestId("reader-notice")).toContainText("Attention Is All You Need");
  await expect(window.getByTestId("app-root")).toHaveAttribute("data-screen", "tasks");

  await window.getByTestId("open-pdf").setInputFiles(join(test.info().project.testDir, "fixtures/sample-paper.pdf"));
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await window.getByTestId("home-tab").getByRole("tab").click();
  await window.getByTestId("review-open-page").first().click();
  await expect(window.getByTestId("reader-notice")).toContainText("Attention Is All You Need");
  await expect(window.getByTestId("app-root")).toHaveAttribute("data-screen", "tasks");
  await app.close();
});

test("takes keys for the next claim while the last one is still being saved", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-review-slow-"));
  copyFileSync(join(test.info().project.testDir, "fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
  const { app, window } = await launch(userDataDir);
  await app.evaluate(({ ipcMain }) => {
    const handlers: unknown = Reflect.get(ipcMain, "_invokeHandlers");
    const confirm: unknown = handlers instanceof Map ? handlers.get("review:confirm") : undefined;
    if (typeof confirm !== "function") {
      throw new Error("Electron keeps its handlers somewhere else now");
    }
    ipcMain.removeHandler("review:confirm");
    ipcMain.handle("review:confirm", async (...args: readonly unknown[]): Promise<unknown> => {
      const saved: unknown = await Reflect.apply(confirm, undefined, args);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      return saved;
    });
  });
  const transformer = await claimCard(window, "Transformer 只用注意力機制");
  const heads = await claimCard(window, "多頭注意力");

  await transformer(window).focus();
  await window.keyboard.press("Enter");
  await expect(heads(window)).toHaveAttribute("data-selected", "true");
  await window.keyboard.press("r");
  const reason = heads(window).getByTestId("review-reject-reason");
  await expect(reason).toBeFocused({ timeout: 1_000 });
  await reason.fill("還在寫");
  await window.waitForTimeout(2_500);
  await expect(reason).toHaveValue("還在寫");
  await app.close();
});
