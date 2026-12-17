import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const sample = (): string => join(test.info().project.testDir, "fixtures/sample-paper.pdf");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(sample());
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  return { app, window };
}

function viewerOf(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function firstPage(window: Page): Promise<Box> {
  const { viewer } = viewerOf(window);
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  const box = await viewer.locator('.page[data-page-number="1"]').boundingBox();
  if (box === null) {
    throw new Error("The first page has no position on screen");
  }
  return box;
}

async function pickTool(window: Page, name: "ink" | "text" | "area"): Promise<void> {
  const tool = viewerOf(window).reader.locator(`.toolbar-button.${name}`);
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  await expect(tool).toHaveClass(/\bactive\b/);
}

async function drag(window: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await window.mouse.move(from.x, from.y);
  await window.mouse.down();
  await window.mouse.move((from.x + to.x) / 2, to.y, { steps: 8 });
  await window.mouse.move(to.x, to.y, { steps: 8 });
  await window.mouse.up();
}

const boxed = "Check the second figure";

test("keeps ink, text box and image annotations after the app restarts", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-shapes-"));
  try {
    const opened = await launch(userDataDir);
    const events = opened.window.getByTestId("annotation-event");
    const page = await firstPage(opened.window);
    const at = (fx: number, fy: number) => ({ x: page.x + page.width * fx, y: page.y + page.height * fy });

    await pickTool(opened.window, "ink");
    await drag(opened.window, at(0.2, 0.75), at(0.5, 0.85));
    await expect(opened.window.locator('[data-testid="annotation-event"][data-type="ink"]')).toHaveCount(1);

    await pickTool(opened.window, "area");
    await drag(opened.window, at(0.55, 0.7), at(0.85, 0.9));
    await expect(opened.window.locator('[data-testid="annotation-event"][data-type="image"]')).toHaveCount(1);

    await pickTool(opened.window, "text");
    await opened.window.mouse.click(at(0.3, 0.95).x, at(0.3, 0.95).y);
    const text = opened.window.locator('[data-testid="annotation-event"][data-type="text"]');
    await expect(text).toHaveCount(1);
    const words = text.getByTestId("annotation-comment");
    await words.fill(boxed);
    await words.blur();
    await expect(text).toContainText(boxed);

    await expect(events).toHaveCount(3);
    await expect(opened.window.getByTestId("annotation-unsupported")).toHaveCount(0);
    await expect(opened.window.getByTestId("reader-error")).toHaveCount(0);
    await opened.window.screenshot({ path: test.info().outputPath("annotate-shapes-made.png") });
    await opened.app.close();

    const reopened = await launch(userDataDir);
    const kept = reopened.window.getByTestId("annotation-event");
    await expect(kept).toHaveCount(3);
    await expect(reopened.window.locator('[data-testid="annotation-event"][data-type="text"]')).toContainText(boxed);
    await expect(viewerOf(reopened.window).reader.locator("#annotations .annotation")).toHaveCount(3, { timeout: 30_000 });
    await expect(reopened.window.getByTestId("reader-error")).toHaveCount(0);
    await reopened.window.screenshot({ path: test.info().outputPath("annotate-shapes-reopened.png") });

    await reopened.window.locator('[data-testid="annotation-event"][data-type="ink"]').getByTestId("annotation-delete").click();
    await expect(kept).toHaveCount(2);
    await reopened.app.close();

    const again = await launch(userDataDir);
    await expect(again.window.getByTestId("annotation-event")).toHaveCount(2);
    await expect(again.window.locator('[data-testid="annotation-event"][data-type="ink"]')).toHaveCount(0);
    await again.app.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
});
