import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

async function openInReader(window: Page, file: string) {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(file);
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  const viewer = reader.frameLocator('iframe[src*="viewer.html"]');
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  return { reader, viewer };
}

async function pageWidth(window: Page, page: number): Promise<number> {
  const box = await window
    .frameLocator('[data-testid="reader-frame"]')
    .frameLocator('iframe[src*="viewer.html"]')
    .locator(`.page[data-page-number="${String(page)}"]`)
    .boundingBox();
  if (box === null) {
    throw new Error(`Page ${String(page)} has no position on screen`);
  }
  return box.width;
}

test("reopens each paper on the page and zoom where it was left, also after a restart", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-resume-"));
  let app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  let window = await app.firstWindow();
  await wideWindow(app, window);

  const { reader } = await openInReader(window, fixture("eight-page-paper.pdf"));
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "1");
  const startWidth = await pageWidth(window, 1);
  await reader.getByTitle("Zoom In").click();
  await reader.getByTitle("Zoom In").click();
  await expect.poll(() => pageWidth(window, 1)).toBeGreaterThan(startWidth * 1.1);
  for (let step = 0; step < 4; step += 1) {
    await reader.getByTitle("Next Page").click();
  }
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "5");
  const zoomedWidth = await pageWidth(window, 5);
  await expect
    .poll(() => window.evaluate(() => globalThis.localStorage.getItem("kowhai.reader.views") ?? ""))
    .toContain('"pageIndex":4');

  await app.close();
  app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  window = await app.firstWindow();
  await wideWindow(app, window);

  await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "5", { timeout: 30_000 });
  expect(Math.abs((await pageWidth(window, 5)) - zoomedWidth)).toBeLessThan(2);
  await window.screenshot({ path: test.info().outputPath("reader-resume.png") });

  await openInReader(window, fixture("sample-paper.pdf"));
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "1");

  await openInReader(window, fixture("eight-page-paper.pdf"));
  await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "5");
  await expect(window.getByTestId("reader-error")).toHaveCount(0);

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});
