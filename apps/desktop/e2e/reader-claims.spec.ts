import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeClaimLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";
import { selectedZoteroText, zoteroMarks } from "./zotero-marks";

const lineOnPageSix = "Quote this line from the sixth page.";
const lineOnPageOne = "Page one opens the paper.";

test("the reader marks the AI's claims in the PDF and lists them in the panel", async () => {
  const paperFile = join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-reader-claims-"));
  writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
    { text: "第六頁的論點。", page: 5, exact: lineOnPageSix, confirmed: true },
    { text: "第一頁的論點。", page: 0, exact: lineOnPageOne, confirmed: false },
    { text: "找不到出處的論點。", page: 2, exact: "Words this paper never had.", confirmed: false },
  ]);
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(paperFile);

    const cards = window.getByTestId("reader-claim");
    await expect(cards).toHaveCount(3);
    await expect(cards.filter({ hasText: "找不到出處的論點。" })).toHaveAttribute("data-marked", "no", { timeout: 30_000 });
    await expect
      .poll(async () => (await zoteroMarks(window)).map(({ text, comment }) => ({ text, comment })), { timeout: 30_000 })
      .toEqual([
        { text: lineOnPageOne, comment: "待確認：第一頁的論點。" },
        { text: lineOnPageSix, comment: "第六頁的論點。" },
      ]);
    await expect(window.getByTestId("annotation-event")).toHaveCount(0);

    await cards.filter({ hasText: "第六頁的論點。" }).getByTestId("reader-claim-go").click();
    await expect.poll(() => selectedZoteroText(window)).toBe(lineOnPageSix);
    await expect(window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await window.screenshot({ path: test.info().outputPath("reader-claims.png") });

    const waiting = cards.filter({ hasText: "第一頁的論點。" });
    await expect(waiting).toHaveAttribute("data-state", "pending");
    const claimId = await waiting.getAttribute("data-id");
    await window.evaluate((id) => globalThis.kowhai.review.confirm(id ?? ""), claimId);
    await expect(waiting).toHaveAttribute("data-state", "verified");
    await expect.poll(async () => (await zoteroMarks(window)).map((mark) => mark.comment)).toContain("第一頁的論點。");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
