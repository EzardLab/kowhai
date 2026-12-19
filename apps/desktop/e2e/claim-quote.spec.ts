import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { writeClaimLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const confirmedClaim = "第六頁說明這句話可以被引用。";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function quotedLine(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: lineOnPageSix }).first();
}

test("a confirmed AI claim can be quoted into the note beside it and opens the PDF at its page", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-claim-quote-"));
  const apps: ElectronApplication[] = [];
  try {
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile()) }, [
      { text: confirmedClaim, page: 5, exact: lineOnPageSix, confirmed: true },
      { text: "這則還沒有人確認。", page: 1, exact: "Page one opens the paper.", confirmed: false },
    ]);

    const first = await launch(userDataDir);
    apps.push(first.app);
    await first.window.getByTestId("open-pdf").setInputFiles(paperFile());
    const cards = first.window.getByTestId("reader-claim");
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: "這則還沒有人確認。" }).getByTestId("reader-claim-quote")).toHaveCount(0);
    await cards.filter({ hasText: confirmedClaim }).getByTestId("reader-claim-quote").click();

    const note = first.window.getByTestId("reader-note");
    await expect(note.getByTestId("note-claim-text")).toHaveText(confirmedClaim);
    const jump = note.getByTestId("note-claim-jump");
    await expect(jump).toHaveText("AI 論點 · 第 6 頁 · 回到原文");
    await jump.click();
    await expect(quotedLine(first.window)).toBeInViewport({ timeout: 30_000 });
    await expect(first.window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await expect(note).toBeVisible();
    await first.window.screenshot({ path: test.info().outputPath("claim-quote-reader.png") });
    await first.app.close();

    const second = await launch(userDataDir);
    apps.push(second.app);
    await second.window.getByTestId("nav-library").click();
    await second.window.getByTestId("library-row").click();
    const kept = second.window.getByTestId("paper-note");
    await expect(kept.getByTestId("note-claim-text")).toHaveText(confirmedClaim);
    await expect(kept.getByTestId("note-claim-jump")).toHaveText("AI 論點 · 第 6 頁 · 回到原文");
    await second.app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close()));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
