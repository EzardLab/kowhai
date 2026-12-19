import { copyFileSync, mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeClaimLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";

test("任務 confirms every claim whose quote was found, after asking, and leaves the rest", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-confirm-matching-"));
  copyFileSync(join(test.info().project.testDir, "fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await window.getByTestId("nav-tasks").click();
  await expect(window.getByTestId("review-count")).toHaveText("4 個待確認");
  const button = window.getByTestId("claims-confirm-matching");
  await expect(button).toHaveText("確認引文相符的 3 則");

  const edited = window.locator('[data-testid="review-claim"][data-state="pending"]').first();
  await edited.getByTestId("review-edit").click();
  await expect(button).toHaveText("確認引文相符的 2 則");
  await window.getByTestId("review-edit-text").press("Escape");
  await expect(button).toHaveText("確認引文相符的 3 則");

  await button.click();
  await window.getByTestId("claims-confirm-matching-cancel").click();
  await expect(window.getByTestId("review-count")).toHaveText("4 個待確認");

  await button.click();
  await window.screenshot({ path: test.info().outputPath("confirm-matching-ask.png") });
  await window.getByTestId("claims-confirm-matching-yes").click();
  await expect(window.getByTestId("review-count")).toHaveText("1 個待確認");
  await expect(window.getByTestId("review-cards").getByTestId("review-claim")).toHaveCount(1);
  await expect(window.getByTestId("review-cards").getByTestId("review-quote")).toHaveAttribute("data-check", "not-found");
  await expect(button).toHaveCount(0);
  await expect(window.getByTestId("claims-confirm-matching-error")).toHaveCount(0);
  await app.close();
});

test("the reader confirms the claims whose words are in the PDF and leaves the one that is not", async () => {
  const paperFile = join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-confirm-matching-reader-"));
  writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
    { text: "第一頁的論點。", page: 0, exact: "Page one opens the paper.", confirmed: false },
    { text: "找不到出處的論點。", page: 2, exact: "Words this paper never had.", confirmed: false },
    { text: "第六頁的論點。", page: 5, exact: "Quote this line from the sixth page.", confirmed: false },
  ]);
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    const cards = window.getByTestId("reader-claim");
    const doubtful = cards.filter({ hasText: "找不到出處的論點。" });
    await expect(doubtful).toHaveAttribute("data-marked", "no", { timeout: 30_000 });
    const button = window.getByTestId("claims-confirm-matching");
    await expect(button).toHaveText("確認引文相符的 2 則");

    const first = cards.filter({ hasText: "第一頁的論點。" });
    await first.getByTestId("reader-claim-edit").click();
    await expect(button).toHaveCount(0);
    await first.getByTestId("reader-claim-edit-text").press("Escape");

    await button.click();
    await window.screenshot({ path: test.info().outputPath("confirm-matching-reader.png") });
    await window.getByTestId("claims-confirm-matching-yes").click();
    await expect(window.locator('[data-testid="reader-claim"][data-state="verified"]')).toHaveCount(2);
    await expect(doubtful).toHaveAttribute("data-state", "pending");
    await expect(button).toHaveCount(0);
    await expect(window.getByTestId("claims-confirm-matching-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
