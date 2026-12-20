import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);
const shortcut = process.platform === "darwin" ? "Meta+Shift+KeyF" : "Control+Shift+KeyF";

async function openPaper(window: Page) {
  await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
  return shownPaper(window);
}

async function shownPaper(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  return reader;
}

async function pdfWidth(window: Page): Promise<number> {
  const box = await window.frameLocator('[data-testid="reader-frame"]').locator('iframe[src*="viewer.html"]').boundingBox();
  return box?.width ?? 0;
}

async function sizeWindow(app: ElectronApplication, window: Page, width: number, height: number) {
  await expect(window.getByTestId("app-root")).toBeVisible();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false)).toBe(true);
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
  await expect.poll(() => window.evaluate<number>("innerWidth")).toBe(width);
}

function toolbarOverflow(window: Page): Promise<number> {
  const frame = window.frames().find((each) => each.url().includes("reader.html"));
  if (frame === undefined) {
    throw new Error("The reader frame is not loaded");
  }
  return frame.evaluate<number>(
    "Math.max(document.querySelector('.toolbar').scrollWidth - document.querySelector('.toolbar').clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth)",
  );
}

test("reading mode hides the icon rail for the PDF, works from inside the PDF and is kept after a restart, and the bar buttons stay put when clicked", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-reading-"));
  let app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  let window = await app.firstWindow();

  await sizeWindow(app, window, 1440, 900);
  const reader = await openPaper(window);
  await expect(window.getByTestId("app-nav")).toBeVisible();
  await expect(window.getByTestId("reader-panel")).toBeVisible();
  await expect(reader.locator(".sidebar-content")).toBeHidden();
  const withNav = await pdfWidth(window);
  const railWidth = (await window.getByTestId("app-nav").boundingBox())?.width ?? 0;
  expect(railWidth).toBeGreaterThan(40);

  const frameTop = (await window.getByTestId("reader-frame").boundingBox())?.y ?? Number.POSITIVE_INFINITY;
  expect(frameTop).toBeLessThanOrEqual(45);
  const toggle = window.getByTestId("reader-panel-toggle");
  const toggleBefore = await toggle.boundingBox();
  const readingBefore = await window.getByTestId("reader-reading-mode").boundingBox();
  await toggle.click();
  await expect(window.getByTestId("reader-panel")).toBeHidden();
  expect(await toggle.boundingBox()).toEqual(toggleBefore);
  expect(await window.getByTestId("reader-reading-mode").boundingBox()).toEqual(readingBefore);
  await toggle.click();
  await expect(window.getByTestId("reader-panel")).toBeVisible();

  await window.getByTestId("reader-reading-mode").click();
  await expect(window.getByTestId("app-nav")).toBeHidden();
  await expect(window.getByTestId("reader-reading-mode")).toHaveAttribute("aria-pressed", "true");
  await expect(window.getByTestId("reading-back")).toHaveText("書庫");
  await expect.poll(() => pdfWidth(window)).toBeGreaterThan(withNav + railWidth - 2);
  await window.screenshot({ path: test.info().outputPath("reading-mode-1440.png") });

  await reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().click();
  await window.keyboard.press(shortcut);
  await expect(window.getByTestId("app-nav")).toBeVisible();
  await window.keyboard.press(shortcut);
  await expect(window.getByTestId("app-nav")).toBeHidden();

  await app.close();
  app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  window = await app.firstWindow();
  await sizeWindow(app, window, 1440, 900);
  await shownPaper(window);
  await expect(window.getByTestId("app-nav")).toBeHidden();
  await window.getByTestId("reader-reading-mode").click();
  await expect(window.getByTestId("app-nav")).toBeVisible();
  await expect(window.getByTestId("reading-back")).toHaveCount(0);
  await expect(window.getByTestId("reader-error")).toHaveCount(0);

  await window.getByTestId("reader-reading-mode").click();
  await window.getByTestId("reading-back").click();
  await expect(window.getByTestId("library-screen")).toBeVisible();

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});

test("a narrow window keeps the icon rail, hides the panel, keeps the reader toolbar whole and floats the panel when asked", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-narrow-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();

  await sizeWindow(app, window, 1000, 760);
  await openPaper(window);
  await expect(window.getByTestId("reader-body")).toHaveAttribute("data-narrow", "true");
  await expect(window.getByTestId("app-nav")).toBeVisible();
  await expect(window.getByTestId("reader-panel")).toBeHidden();
  await expect.poll(() => toolbarOverflow(window)).toBe(0);
  await expect.poll(() => pdfWidth(window)).toBeGreaterThan(900);
  await expect(window.getByTestId("reader-tab")).toBeInViewport({ ratio: 1 });
  await expect(window.getByTestId("reader-panel-toggle")).toBeInViewport({ ratio: 1 });
  await window.screenshot({ path: test.info().outputPath("narrow-1000.png") });

  const beforePanel = await pdfWidth(window);
  await window.getByTestId("reader-panel-toggle").click();
  await expect(window.getByTestId("reader-panel")).toBeVisible();
  await expect(window.getByTestId("reader-panel")).toHaveAttribute("data-floats", "true");
  await expect.poll(async () => Math.abs((await pdfWidth(window)) - beforePanel)).toBeLessThan(2);

  await window.getByTestId("reader-reading-mode").click();
  await expect(window.getByTestId("app-nav")).toBeHidden();
  await window.getByTestId("reader-reading-mode").click();
  await expect(window.getByTestId("app-nav")).toBeVisible();

  await sizeWindow(app, window, 1440, 900);
  await expect(window.getByTestId("reader-body")).toHaveAttribute("data-narrow", "false");
  await expect(window.getByTestId("app-nav")).toBeVisible();
  await expect(window.getByTestId("reader-panel")).toBeVisible();
  await expect(window.getByTestId("reader-panel")).not.toHaveAttribute("data-floats", "true");
  await expect(window.getByTestId("reader-error")).toHaveCount(0);

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});
