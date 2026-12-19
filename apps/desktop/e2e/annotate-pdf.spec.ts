import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { selectedZoteroText, zoteroMarks } from "./zotero-marks";
import { wideWindow } from "./wide-window";

const sample = (): string => join(test.info().project.testDir, "fixtures/sample-paper.pdf");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

async function chooseSample(window: Page): Promise<void> {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(sample());
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
}

function viewerOf(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

async function highlightLine(window: Page, text: string): Promise<void> {
  const { reader, viewer } = viewerOf(window);
  const line = viewer.locator(".textLayer span", { hasText: text }).first();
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

const first = "People and agents read";
const second = "A highlight on the line above";
const note = "Key claim for chapter 2";

test("keeps highlights, colour changes, comments and deletes after the app restarts", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-annotate-"));
  try {
    const opened = await launch(userDataDir);
    await chooseSample(opened.window);
    const events = opened.window.getByTestId("annotation-event");
    await highlightLine(opened.window, first);
    await expect(events).toHaveCount(1);
    await highlightLine(opened.window, second);
    await expect(events).toHaveCount(2);
    await expect(events.nth(0)).toContainText(first);
    await expect(events.nth(1)).toContainText(second);

    await events.nth(1).getByTestId("annotation-go").click();
    await expect.poll(() => selectedZoteroText(opened.window)).toContain(second);
    await events.nth(0).getByTestId("annotation-go").click();
    await expect.poll(() => selectedZoteroText(opened.window)).toContain(first);

    const comment = events.nth(0).getByTestId("annotation-comment");
    await comment.fill(note);
    await comment.blur();
    await expect.poll(async () => (await zoteroMarks(opened.window)).filter((mark) => mark.comment === note).length).toBe(1);
    await expect(comment).toHaveValue(note);

    await events.nth(0).locator('[data-testid="annotation-color"][data-color="#5fb236"]').click();
    await expect(events.nth(0)).toHaveAttribute("data-color", "#5fb236");
    await events.nth(1).getByTestId("annotation-delete").click();
    await expect(events).toHaveCount(1);
    await expect.poll(async () => (await zoteroMarks(opened.window)).length).toBe(1);
    await expect(opened.window.getByTestId("reader-error")).toHaveCount(0);
    await opened.app.close();

    const reopened = await launch(userDataDir);
    const kept = reopened.window.getByTestId("annotation-event");
    await expect(kept).toHaveCount(1);
    await expect(kept.first()).toContainText(first);
    await expect(kept.first()).toHaveAttribute("data-color", "#5fb236");
    await expect(kept.first()).toHaveAttribute("data-relocate", "no");
    await expect(kept.first().getByTestId("annotation-comment")).toHaveValue(note);
    await expect.poll(async () => (await zoteroMarks(reopened.window)).length, { timeout: 30_000 }).toBe(1);
    await reopened.window.screenshot({ path: test.info().outputPath("annotate-pdf-reopened.png") });

    await kept.first().getByTestId("annotation-delete").click();
    await expect(kept).toHaveCount(0);
    await reopened.app.close();

    const emptied = await launch(userDataDir);
    await expect(viewerOf(emptied.window).viewer.locator(".textLayer span", { hasText: first }).first()).toBeVisible({ timeout: 30_000 });
    await expect(emptied.window.getByTestId("annotation-event")).toHaveCount(0);
    await emptied.app.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
});
