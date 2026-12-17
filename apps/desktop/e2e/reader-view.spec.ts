import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

async function openPdf(userDataDir: string, file: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(join(test.info().project.testDir, "fixtures", file));
  await expect(window.getByTestId("open-pdf-name")).toHaveText(file);
  return { app, window };
}

function viewerOf(window: Page) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

test("shows two pages side by side from the reader bar and from the right-click menu", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-view-"));
  const { app, window } = await openPdf(userDataDir, "eight-page-paper.pdf");
  try {
    const { reader, viewer } = viewerOf(window);
    await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
    const single = window.getByTestId("reader-spread-single");
    const double = window.getByTestId("reader-spread-double");
    await expect(single).toHaveAttribute("aria-pressed", "true");

    await double.click();
    await expect(double).toHaveAttribute("aria-pressed", "true");
    await expect(viewer.locator(".spread").first()).toBeVisible();

    await viewer.locator(".page").first().click({ button: "right", position: { x: 40, y: 200 } });
    const menu = reader.locator(".context-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByText("雙頁", { exact: true })).toBeVisible();
    await expect(menu.getByText("垂直捲動", { exact: true })).toBeVisible();
    await window.screenshot({ path: test.info().outputPath("reader-view-menu.png") });
    await menu.getByText("單頁", { exact: true }).click();
    await expect(menu).toHaveCount(0);
    await expect(single).toHaveAttribute("aria-pressed", "true");
    await expect(viewer.locator(".spread")).toHaveCount(0);

    await window.getByTestId("reader-view-more").click();
    await expect(reader.getByText("Spreads", { exact: true })).toBeVisible();
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});

test("right-clicking a highlight on the page opens its own actions", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-view-annotation-"));
  const { app, window } = await openPdf(userDataDir, "sample-paper.pdf");
  try {
    const { reader, viewer } = viewerOf(window);
    const line = viewer.locator(".textLayer span", { hasText: "People and agents read" }).first();
    await expect(line).toBeVisible({ timeout: 30_000 });
    await reader.locator(".toolbar-button.highlight").click();
    const box = await line.boundingBox();
    if (box === null) {
      throw new Error("The sample line has no position on screen");
    }
    const middle = box.y + box.height / 2;
    await window.mouse.move(box.x + 1, middle);
    await window.mouse.down();
    await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
    await window.mouse.up();
    const events = window.getByTestId("annotation-event");
    await expect(events).toHaveCount(1);
    await reader.locator(".toolbar-button.highlight").click();

    await window.mouse.click(box.x + box.width / 2, middle, { button: "right" });
    const menu = reader.locator(".context-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByText("單頁", { exact: true })).toHaveCount(0);
    window.once("dialog", (dialog) => {
      void dialog.accept();
    });
    await menu.getByText("Delete", { exact: true }).click();
    await expect(events).toHaveCount(0);
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});
