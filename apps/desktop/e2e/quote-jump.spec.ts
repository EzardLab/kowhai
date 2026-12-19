import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function viewerOf(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

async function openPaper(window: Page): Promise<void> {
  await window.getByTestId("open-pdf").setInputFiles(paperFile());
  await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
}

async function scrollUntilRendered(window: Page, page: number, line: Locator): Promise<void> {
  const { viewer } = viewerOf(window);
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await viewer.locator(`.page[data-page-number="${String(page)}"]`).scrollIntoViewIfNeeded({ timeout: 5_000 });
    await line.scrollIntoViewIfNeeded({ timeout: 5_000 });
    await expect(line).toBeInViewport({ timeout: 1_000 });
  }).toPass({ timeout: 45_000 });
}

async function highlightLine(window: Page, text: string): Promise<void> {
  const { reader, viewer } = viewerOf(window);
  const line = viewer.locator(".textLayer span", { hasText: text }).first();
  await scrollUntilRendered(window, 6, line);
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
  await window.mouse.move(box.x + box.width + 24, middle, { steps: 10 });
  await window.mouse.up();
}

function quotedLine(window: Page) {
  return viewerOf(window).viewer.locator(".textLayer span", { hasText: lineOnPageSix }).first();
}

async function backToFirstPage(window: Page): Promise<void> {
  const { viewer } = viewerOf(window);
  const first = viewer.locator(".textLayer span", { hasText: "Page one opens the paper." }).first();
  await scrollUntilRendered(window, 1, first);
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "1");
  await expect(quotedLine(window)).not.toBeInViewport();
}

async function quoteInNote(window: Page): Promise<void> {
  await window.getByTestId("annotation-quote").click();
  const note = window.getByTestId("reader-note");
  await expect(note.getByTestId("note-quote-text")).toContainText("Quote this line from the");
  await expect(note.getByTestId("note-editor")).toBeFocused();
  await window.keyboard.type("My own words.");
  await expect(note.getByTestId("note-editor").locator(":scope > p")).toHaveText("My own words.");
  await expect(note.getByTestId("note-quote-text")).not.toContainText("My own words.");
}

async function openNoteInLibrary(window: Page) {
  await window.getByTestId("nav-library").click();
  await window.getByTestId("library-row").filter({ hasText: "eight-page-paper" }).click();
  return window.getByTestId("paper-note");
}

test("a quote in a note opens the reader at its highlight, now, after a restart, and asks for the PDF when it is gone", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-quote-jump-"));
  const apps: ElectronApplication[] = [];
  try {
    const first = await launch(userDataDir);
    apps.push(first.app);
    await openPaper(first.window);
    await highlightLine(first.window, lineOnPageSix);
    await expect(first.window.getByTestId("annotation-event")).toHaveCount(1);
    await expect(first.window.getByTestId("annotation-event")).toHaveAttribute("data-page", "6");
    await backToFirstPage(first.window);

    await quoteInNote(first.window);
    const jump = first.window.getByTestId("reader-note").getByTestId("note-quote-jump");
    await expect(jump).toHaveText("第 6 頁 · 回到原文");
    await jump.click();
    await expect(first.window.getByTestId("reader-screen")).toBeVisible();
    await expect(quotedLine(first.window)).toBeInViewport({ timeout: 15_000 });
    await expect(first.window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await expect(first.window.getByTestId("reader-jump")).toHaveCount(0);
    await first.window.screenshot({ path: test.info().outputPath("quote-jump-open.png") });
    await first.app.close();

    const second = await launch(userDataDir);
    apps.push(second.app);
    const secondNote = await openNoteInLibrary(second.window);
    await expect(secondNote.getByTestId("note-quote-text")).toContainText("Quote this line from the");
    await secondNote.getByTestId("note-quote-jump").click();
    await expect(second.window.getByTestId("reader-screen")).toBeVisible();
    await expect(quotedLine(second.window)).toBeInViewport({ timeout: 30_000 });
    await expect(second.window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await expect(second.window.getByTestId("reader-jump")).toHaveCount(0);
    await second.app.close();

    const papers = join(userDataDir, "papers");
    for (const name of await readdir(papers)) {
      await rm(join(papers, name));
    }
    const third = await launch(userDataDir);
    apps.push(third.app);
    const thirdNote = await openNoteInLibrary(third.window);
    await thirdNote.getByTestId("note-quote-jump").click();
    const bar = third.window.getByTestId("reader-jump");
    await expect(bar).toContainText("要跳到「eight-page-paper」第 6 頁");
    await expect(third.window.getByTestId("reader-notice")).toContainText("還沒同步到這台電腦");
    await third.window.screenshot({ path: test.info().outputPath("quote-jump-ask.png") });
    await openPaper(third.window);
    await expect(quotedLine(third.window)).toBeInViewport({ timeout: 30_000 });
    await expect(third.window.getByTestId("reader-page")).not.toHaveAttribute("data-page", "1");
    await expect(bar).toHaveCount(0);
    await third.app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close()));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
