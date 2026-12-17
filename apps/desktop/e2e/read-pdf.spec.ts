import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

test("opens a PDF in zotero/reader and gets a highlight back as data", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-read-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();

  await window.getByTestId("nav-reader").click();
  await expect(window.getByTestId("reader-empty")).toBeVisible();
  await window.getByTestId("open-pdf").setInputFiles(join(test.info().project.testDir, "fixtures/sample-paper.pdf"));
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");

  const reader = window.frameLocator('[data-testid="reader-frame"]');
  const viewer = reader.frameLocator('iframe[src*="viewer.html"]');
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

  await expect(window.getByTestId("annotation-event")).toHaveCount(1);
  const event = window.getByTestId("annotation-event");
  await expect(event).toHaveAttribute("data-type", "highlight");
  await expect(event).toHaveAttribute("data-page", "1");
  await expect(event).toContainText("People and agents read");
  await expect(window.getByTestId("reader-error")).toHaveCount(0);
  await window.screenshot({ path: test.info().outputPath("read-pdf.png") });

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});

test("a PDF opened in the reader opens again after a restart without choosing the file", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-reopen-"));
  const first = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const firstWindow = await first.firstWindow();
  await wideWindow(first, firstWindow);
  await firstWindow.getByTestId("nav-reader").click();
  await firstWindow.getByTestId("open-pdf").setInputFiles(join(test.info().project.testDir, "fixtures/sample-paper.pdf"));
  await expect(firstWindow.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await first.close();

  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  const viewer = () => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');

  await window.getByTestId("nav-reader").click();
  await expect(window.getByTestId("reader-empty")).toBeVisible();
  const shelf = window.getByTestId("reader-shelf-paper");
  await expect(shelf).toHaveCount(1);
  await expect(shelf).toContainText("sample-paper");
  await window.screenshot({ path: test.info().outputPath("reader-shelf.png") });
  await shelf.click();
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await expect(viewer().locator(".textLayer span", { hasText: "People and agents read" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(window.getByTestId("reader-notice")).toHaveCount(0);

  await window.getByTestId("nav-library").click();
  await window.getByRole("button", { name: /sample-paper/u }).click();
  await window.getByTestId("paper-read").click();
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await expect(window.getByTestId("reader-frame")).toBeVisible();
  await expect(window.getByTestId("reader-error")).toHaveCount(0);

  await app.close();
  await rm(userDataDir, { recursive: true, force: true });
});
