import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await window.getByTestId("nav-review").click();
  await expect(window.getByTestId("review-screen")).toBeVisible();
  return { app, window };
}

function card(window: Page, index: number) {
  return window.getByTestId("review-claim").nth(index);
}

test("shows the empty state when no agent claims wait", async () => {
  const { app, window } = await launch(mkdtempSync(join(tmpdir(), "kowhai-review-empty-")));
  await expect(window.getByTestId("review-empty")).toBeVisible();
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
  await expect(window.getByTestId("review-quote-flag")).toHaveCount(2);
  await expect(window.getByTestId("review-quote-exact")).toContainText("based solely on attention mechanisms");

  await card(window, 2).click();
  await expect(window.getByTestId("review-quote")).toHaveAttribute("data-check", "not-found");
  await expect(window.getByTestId("review-quote-note")).toContainText("找不到");

  await card(window, 0).getByTestId("review-confirm").click();
  await expect(card(window, 0)).toHaveAttribute("data-state", "verified");
  await expect(window.getByTestId("review-count")).toHaveText("3 個待確認");

  await card(window, 1).getByTestId("review-edit").click();
  await card(window, 1).getByTestId("review-edit-text").fill("在 WMT 2014 英德翻譯拿到 28.4 BLEU。");
  await card(window, 1).getByTestId("review-edit-save").click();
  await expect(card(window, 1)).toHaveAttribute("data-state", "verified");
  await expect(card(window, 1).getByTestId("review-original")).toContainText("WMT 2014 英德翻譯達到 28.4 BLEU");

  await card(window, 2).getByTestId("review-reject").click();
  await expect(card(window, 2).getByTestId("review-reject-save")).toBeDisabled();
  await card(window, 2).getByTestId("review-reject-reason").fill("原文找不到這句");
  await card(window, 2).getByTestId("review-reject-save").click();
  await expect(card(window, 2)).toHaveAttribute("data-state", "rejected");
  await expect(window.getByTestId("review-count")).toHaveText("1 個待確認");
  await window.screenshot({ path: test.info().outputPath("review-claims.png") });
  await first.app.close();

  const again = await launch(userDataDir);
  await expect(again.window.getByTestId("review-count")).toHaveText("1 個待確認");
  await expect(card(again.window, 1).getByTestId("review-claim-text")).toHaveText("在 WMT 2014 英德翻譯拿到 28.4 BLEU。");
  await expect(card(again.window, 2).getByTestId("review-reason")).toHaveText("退回原因：原文找不到這句");
  await again.app.close();
});
