import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

async function openSample(userData: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.evaluate("location.hash = '#/library?sample'");
  await expect(window.getByTestId("library-row")).toHaveCount(5);
  return { app, window };
}

async function widthOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  return box === null ? 0 : Math.round(box.width);
}

async function dragHandle(window: Page, testId: string, by: number): Promise<void> {
  const box = await window.getByTestId(testId).boundingBox();
  if (box === null) {
    throw new Error(`${testId} is not on screen`);
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + by, y, { steps: 5 });
  await window.mouse.up();
}

test("resizes the library columns by dragging and remembers the widths", async () => {
  const userData = mkdtempSync(join(tmpdir(), "kowhai-e2e-columns-"));
  const first = await openSample(userData);
  const head = (window: Page, column: string) => window.locator(`[data-column="${column}"]`);
  const authorCell = first.window.getByTestId("library-row").first().locator(".library-cell").nth(2);
  expect(await widthOf(head(first.window, "author"))).toBe(144);
  const titleBefore = await widthOf(head(first.window, "title"));

  await dragHandle(first.window, "library-resize-pdf", -100);
  expect(await widthOf(head(first.window, "pdf"))).toBe(156);
  expect(await widthOf(head(first.window, "title"))).toBe(titleBefore - 100);

  await dragHandle(first.window, "library-resize-author", -80);
  expect(await widthOf(head(first.window, "pdf"))).toBe(76);
  expect(await widthOf(head(first.window, "author"))).toBe(224);
  expect(await widthOf(authorCell)).toBe(224);
  await expect(first.window.getByTestId("library-order")).toBeVisible();

  await first.window.getByTestId("library-resize-venue").focus();
  await first.window.keyboard.press("ArrowRight");
  expect(await widthOf(head(first.window, "year"))).toBe(58);
  expect(await widthOf(head(first.window, "venue"))).toBe(150);

  await dragHandle(first.window, "library-resize-year", 900);
  expect(await widthOf(head(first.window, "year"))).toBe(40);
  expect(await widthOf(head(first.window, "author"))).toBe(242);
  await first.window.screenshot({ path: test.info().outputPath("library-columns.png") });
  await first.app.close();

  const second = await openSample(userData);
  expect(await widthOf(head(second.window, "author"))).toBe(242);
  expect(await widthOf(head(second.window, "venue"))).toBe(150);

  await second.window.getByTestId("library-resize-author").dblclick();
  await expect.poll(() => widthOf(head(second.window, "author"))).toBe(144);
  expect(await widthOf(head(second.window, "title"))).toBe(titleBefore);
  await second.app.close();
});
