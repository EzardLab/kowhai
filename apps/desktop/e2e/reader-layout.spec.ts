import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

async function openPaper(window: Page) {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
  return shownPaper(window);
}

async function shownPaper(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  return reader;
}

async function frameWidth(window: Page): Promise<number> {
  const box = await window.getByTestId("reader-frame").boundingBox();
  return box?.width ?? 0;
}

async function pdfWidth(window: Page): Promise<number> {
  const box = await window.frameLocator('[data-testid="reader-frame"]').locator('iframe[src*="viewer.html"]').boundingBox();
  return box?.width ?? 0;
}

async function sizeWindow(app: ElectronApplication, window: Page) {
  await expect(window.getByTestId("app-root")).toBeVisible();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false)).toBe(true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1200, 800));
  await expect.poll(() => window.evaluate<number>("innerWidth")).toBe(1200);
}

function readerOverflow(window: Page): Promise<number> {
  const frame = window.frames().find((each) => each.url().includes("reader.html"));
  if (frame === undefined) {
    throw new Error("The reader frame is not loaded");
  }
  return frame.evaluate<number>("document.documentElement.scrollWidth - document.documentElement.clientWidth");
}

test("hides the annotation panel and the reader sidebar for more room and keeps them as they were left", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-layout-"));
  let app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  let window = await app.firstWindow();

  await sizeWindow(app, window);
  let reader = await openPaper(window);
  await expect(reader.locator(".sidebar-content")).toBeHidden();
  await expect(window.getByTestId("reader-panel")).toBeVisible();
  await expect.poll(() => readerOverflow(window)).toBe(0);
  const withPanel = await frameWidth(window);

  await window.getByTestId("reader-panel-toggle").click();
  await expect(window.getByTestId("reader-panel")).toBeHidden();
  await expect(window.getByTestId("reader-panel-toggle")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => frameWidth(window)).toBeGreaterThan(withPanel + 200);

  await reader.getByTitle("Toggle Sidebar").click();
  await expect(reader.locator(".sidebar-content")).toBeVisible();
  await expect(reader.locator("#viewThumbnail")).toHaveAttribute("aria-selected", "true");
  await expect(reader.locator("#viewAnnotations")).toBeHidden();
  await reader.getByTitle("Show Outline").click();
  await expect(reader.getByTitle("Show Outline")).toHaveAttribute("aria-selected", "true");
  const withSidebar = await pdfWidth(window);
  await reader.getByTitle("Toggle Sidebar").click();
  await expect(reader.locator(".sidebar-content")).toBeHidden();
  await expect.poll(() => pdfWidth(window)).toBeGreaterThan(withSidebar + 150);
  const roomiest = await pdfWidth(window);
  await expect.poll(() => window.evaluate(() => globalThis.localStorage.getItem("kowhai.reader.layout") ?? "")).toContain('"sidebarOpen":false');

  await app.close();
  app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  window = await app.firstWindow();

  await sizeWindow(app, window);
  reader = await shownPaper(window);
  await expect(window.getByTestId("reader-panel")).toBeHidden();
  await expect(reader.locator(".sidebar-content")).toBeHidden();
  await expect.poll(async () => Math.abs((await pdfWidth(window)) - roomiest)).toBeLessThan(2);
  await window.screenshot({ path: test.info().outputPath("reader-layout.png") });
  await reader.getByTitle("Toggle Sidebar").click();
  await expect(reader.locator(".sidebar-content")).toBeVisible();
  await expect(reader.getByTitle("Show Outline")).toHaveAttribute("aria-selected", "true");

  await window.getByTestId("reader-panel-toggle").click();
  await expect(window.getByTestId("reader-panel")).toBeVisible();
  await expect(window.getByTestId("reader-error")).toHaveCount(0);

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});
