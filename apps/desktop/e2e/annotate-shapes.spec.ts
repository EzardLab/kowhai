import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { zoteroMarks } from "./zotero-marks";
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

type FractionOfPage = readonly [number, number];

async function pointerOnFirstPage(window: Page) {
  const { viewer } = viewerOf(window);
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  const page = viewer.locator('.page[data-page-number="1"]');
  const box = await page.boundingBox();
  if (box === null) {
    throw new Error("The first page has no position on screen");
  }
  const position = ([fx, fy]: FractionOfPage) => ({ x: box.width * fx, y: box.height * fy });
  return {
    async drag(from: FractionOfPage, to: FractionOfPage): Promise<void> {
      await page.hover({ position: position(from), force: true });
      await window.mouse.down();
      for (let step = 1; step <= 10; step += 1) {
        const t = step / 10;
        await page.hover({ position: position([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]), force: true });
      }
      await window.mouse.up();
    },
    click: (spot: FractionOfPage) => page.click({ position: position(spot), force: true }),
  };
}

async function pickTool(window: Page, name: "ink" | "text" | "area"): Promise<void> {
  const tool = viewerOf(window).reader.locator(`.toolbar-button.${name}`);
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  await expect(tool).toHaveClass(/\bactive\b/);
}

const boxed = "Check the second figure";

test("keeps ink, text box and image annotations after the app restarts", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-shapes-"));
  const apps: ElectronApplication[] = [];
  try {
    const opened = await launch(userDataDir);
    await chooseSample(opened.window);
    apps.push(opened.app);
    const events = opened.window.getByTestId("annotation-event");
    const page = await pointerOnFirstPage(opened.window);

    await pickTool(opened.window, "ink");
    await page.drag([0.2, 0.3], [0.5, 0.45]);
    await expect(opened.window.locator('[data-testid="annotation-event"][data-type="ink"]')).toHaveCount(1);

    await pickTool(opened.window, "area");
    await page.drag([0.55, 0.3], [0.85, 0.55]);
    await expect(opened.window.locator('[data-testid="annotation-event"][data-type="image"]')).toHaveCount(1);

    await pickTool(opened.window, "text");
    await page.click([0.3, 0.75]);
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
    apps.push(reopened.app);
    const kept = reopened.window.getByTestId("annotation-event");
    await expect(kept).toHaveCount(3);
    await expect(reopened.window.locator('[data-testid="annotation-event"][data-type="text"]')).toContainText(boxed);
    await expect.poll(async () => (await zoteroMarks(reopened.window)).length, { timeout: 30_000 }).toBe(3);
    await expect(reopened.window.getByTestId("reader-error")).toHaveCount(0);
    await reopened.window.screenshot({ path: test.info().outputPath("annotate-shapes-reopened.png") });

    await reopened.window.locator('[data-testid="annotation-event"][data-type="ink"]').getByTestId("annotation-delete").click();
    await expect(kept).toHaveCount(2);
    await reopened.app.close();

    const again = await launch(userDataDir);
    apps.push(again.app);
    await expect(again.window.getByTestId("annotation-event")).toHaveCount(2);
    await expect(again.window.locator('[data-testid="annotation-event"][data-type="ink"]')).toHaveCount(0);
    await again.app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close().catch(() => undefined)));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
