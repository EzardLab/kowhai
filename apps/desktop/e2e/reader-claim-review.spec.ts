import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeClaimLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";

test("waiting claims can be confirmed, edited and rejected beside the PDF", async () => {
  const paperFile = join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-reader-claim-review-"));
  writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
    { text: "直接確認的論點。", page: 0, exact: "Page one opens the paper.", confirmed: false },
    { text: "要改寫的論點。", page: 2, exact: "Words this paper never had.", confirmed: false },
    { text: "要退回的論點。", page: 5, exact: "Quote this line from the sixth page.", confirmed: false },
  ]);
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(paperFile);

    const cards = window.getByTestId("reader-claim");
    await expect(cards).toHaveCount(3);

    const plain = cards.filter({ hasText: "直接確認的論點。" });
    await expect(plain.getByTestId("reader-claim-quote")).toHaveCount(0);
    await plain.getByTestId("reader-claim-confirm").click();
    await expect(plain).toHaveAttribute("data-state", "verified");
    await expect(plain.getByTestId("reader-claim-confirm")).toHaveCount(0);
    await expect(plain.getByTestId("reader-claim-quote")).toBeVisible();

    const reworded = cards.nth(1);
    await reworded.getByTestId("reader-claim-edit").click();
    await expect(reworded.getByTestId("reader-claim-edit-text")).toHaveValue("要改寫的論點。");
    await reworded.getByTestId("reader-claim-edit-text").press("Escape");
    await expect(reworded.getByTestId("reader-claim-edit-text")).toHaveCount(0);
    await expect(reworded).toHaveAttribute("data-state", "pending");
    await reworded.getByTestId("reader-claim-edit").click();
    await reworded.getByTestId("reader-claim-edit-text").fill("改寫後的論點。");
    await window.screenshot({ path: test.info().outputPath("reader-claim-edit.png") });
    await reworded.getByTestId("reader-claim-edit-save").click();
    await expect(reworded).toHaveAttribute("data-state", "verified");
    await expect(reworded).toContainText("改寫後的論點。");

    const refused = cards.filter({ hasText: "要退回的論點。" });
    await refused.getByTestId("reader-claim-reject").click();
    await refused.getByTestId("reader-claim-reject-quick").first().click();
    await expect(cards).toHaveCount(2);
    await window.screenshot({ path: test.info().outputPath("reader-claims-reviewed.png") });

    const states = await window.evaluate(async () => (await globalThis.kowhai.review.list()).flatMap((paper) => paper.claims.map(({ text, state }) => `${state} ${text}`)));
    expect(states.sort()).toEqual(["rejected 要退回的論點。", "verified 改寫後的論點。", "verified 直接確認的論點。"].sort());
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
    await expect(window.getByTestId("reader-claim-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
