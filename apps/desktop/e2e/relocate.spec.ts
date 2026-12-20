import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { selectedZoteroText, zoteroMarks } from "./zotero-marks";
import { wideWindow } from "./wide-window";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const neverWritten = "Words this paper never had.";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

async function openPaper(window: Page): Promise<void> {
  await window.getByTestId("open-pdf").setInputFiles(paperFile());
  await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
}

function viewerOf(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

async function storeLostHighlights(window: Page): Promise<void> {
  const content = readFileSync(paperFile());
  const sha256 = createHash("sha256").update(content).digest("hex");
  await window.evaluate(
    async ({ sha256: hash, bytes, line, missing }) => {
      const paper = await globalThis.kowhai.reader.openPaper({ sha256: hash, fileName: "eight-page-paper.pdf", content: new Uint8Array(bytes) });
      await globalThis.kowhai.reader.addAnnotation({
        paperId: paper.paperId,
        draft: {
          kind: "highlight",
          page: 2,
          rects: [[72, 700, 300, 712]],
          quote: { exact: line, prefix: "Sixth page ", suffix: " The note jumps back here." },
          color: "#ffd400",
          comment: "",
        },
      });
      await globalThis.kowhai.reader.addAnnotation({
        paperId: paper.paperId,
        draft: { kind: "highlight", page: 0, rects: [[72, 700, 300, 712]], quote: { exact: missing, prefix: "", suffix: "" }, color: "#ff6666", comment: "" },
      });
    },
    { sha256, bytes: [...content], line: lineOnPageSix, missing: neverWritten },
  );
}

test("finds a highlight that lost its place by its words and keeps the new place after a restart", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-relocate-"));
  try {
    const opened = await launch(userDataDir);
    await openPaper(opened.window);
    await storeLostHighlights(opened.window);
    await openPaper(opened.window);

    const events = opened.window.getByTestId("annotation-event");
    const moving = events.filter({ hasText: lineOnPageSix });
    const missing = events.filter({ hasText: neverWritten });
    await expect(moving).toHaveAttribute("data-relocate", "yes", { timeout: 30_000 });
    await expect(missing).toHaveAttribute("data-relocate", "yes");
    await expect(moving).toHaveAttribute("data-page", "3");
    await expect(missing.getByTestId("annotation-delete")).toBeInViewport({ ratio: 1 });
    await expect(viewerOf(opened.window).viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });

    await moving.getByTestId("annotation-relocate").click();
    await expect(moving).toHaveAttribute("data-page", "6");
    await expect(moving).toHaveAttribute("data-relocate", "no");
    await expect(moving.getByTestId("annotation-relocate")).toHaveCount(0);
    await expect.poll(() => selectedZoteroText(opened.window)).toContain(lineOnPageSix);
    const pageSix = viewerOf(opened.window).viewer.locator('.page[data-page-number="6"]');
    await expect(pageSix.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
    await expect(pageSix.locator(".textLayer span", { hasText: lineOnPageSix }).first()).toBeInViewport();
    await opened.window.screenshot({ path: test.info().outputPath("relocate-moved.png") });

    await missing.getByTestId("annotation-relocate").click();
    await expect(missing).toHaveAttribute("data-relocate", "missing");
    await expect(missing).toContainText("找不到這段文字");
    await expect(missing.getByTestId("annotation-relocate")).toHaveCount(0);
    await expect(opened.window.getByTestId("reader-error")).toHaveCount(0);
    await opened.app.close();

    const reopened = await launch(userDataDir);
    const kept = reopened.window.getByTestId("annotation-event").filter({ hasText: lineOnPageSix });
    await expect(kept).toHaveAttribute("data-page", "6");
    await expect.poll(async () => (await zoteroMarks(reopened.window)).length, { timeout: 30_000 }).toBe(2);
    await expect(kept).toHaveAttribute("data-relocate", "no", { timeout: 30_000 });
    await reopened.app.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
});
