import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { writeClaimLibrary } from "./seed-library";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const confirmedClaim = "第六頁說明這句話可以被引用。";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  return { app, window: await app.firstWindow() };
}

function quotedLine(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: lineOnPageSix }).first();
}

async function openNote(window: Page): Promise<void> {
  await window.getByTestId("nav-notes").click();
  await expect(window.getByTestId("notes-screen")).toHaveAttribute("data-state", "ready");
  await window.getByTestId("notes-paper").filter({ hasText: "Eight page paper" }).click();
}

test("a confirmed AI claim can be quoted into a note and opens the reader at its page", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-claim-quote-"));
  const apps: ElectronApplication[] = [];
  try {
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile()) }, [
      { text: confirmedClaim, page: 5, exact: lineOnPageSix, confirmed: true },
      { text: "這則還沒有人確認。", page: 1, exact: "Page one opens the paper.", confirmed: false },
    ]);

    const first = await launch(userDataDir);
    apps.push(first.app);
    await openNote(first.window);
    await expect(first.window.getByTestId("note-claim")).toHaveCount(1);
    await expect(first.window.getByTestId("note-claim")).toContainText(confirmedClaim);
    await expect(first.window.getByTestId("note-claims-waiting")).toContainText("還有 1 則論點在「待確認」");

    await first.window.getByTestId("note-editor").click();
    await first.window.getByTestId("note-quote-claim").click();
    await expect(first.window.getByTestId("note-claim-text")).toHaveText(confirmedClaim);
    const jump = first.window.getByTestId("note-claim-jump");
    await expect(jump).toHaveText("AI 論點 · 第 6 頁 · 回到原文");
    await first.window.screenshot({ path: test.info().outputPath("claim-quote-note.png") });

    await jump.click();
    await expect(first.window.getByTestId("reader-screen")).toBeVisible();
    const bar = first.window.getByTestId("reader-jump");
    await expect(bar).toContainText("要跳到「Eight page paper」第 6 頁");
    await first.window.getByTestId("open-pdf").setInputFiles(paperFile());
    await expect(quotedLine(first.window)).toBeInViewport({ timeout: 30_000 });
    await expect(first.window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await expect(bar).toHaveCount(0);
    await first.window.screenshot({ path: test.info().outputPath("claim-quote-reader.png") });
    await first.app.close();

    const second = await launch(userDataDir);
    apps.push(second.app);
    await openNote(second.window);
    await expect(second.window.getByTestId("note-claim-text")).toHaveText(confirmedClaim);
    await expect(second.window.getByTestId("note-claim-jump")).toHaveText("AI 論點 · 第 6 頁 · 回到原文");
    await second.app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close()));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("the notes panel says when no claim is confirmed yet", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-claim-empty-"));
  const apps: ElectronApplication[] = [];
  try {
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile()) }, [
      { text: "這則還沒有人確認。", page: 1, exact: "Page one opens the paper.", confirmed: false },
    ]);
    const { app, window } = await launch(userDataDir);
    apps.push(app);
    await openNote(window);
    await expect(window.getByTestId("note-claims-empty")).toBeVisible();
    await expect(window.getByTestId("note-claim-count")).toHaveText("0");
    await expect(window.getByTestId("note-claims-waiting")).toContainText("還有 1 則論點");
    await app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close()));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
