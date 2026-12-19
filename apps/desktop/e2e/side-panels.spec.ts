import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

async function launch(userData: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await expect(window.getByTestId("folder-column")).toBeVisible();
  return { app, window };
}

async function panelWidth(window: Page, id: string): Promise<number> {
  const box = await window.getByTestId(`panel-resize-${id}`).locator("xpath=..").boundingBox();
  return box === null ? 0 : Math.round(box.width);
}

async function drag(window: Page, id: string, by: number): Promise<void> {
  const box = await window.getByTestId(`panel-resize-${id}`).boundingBox();
  if (box === null) {
    throw new Error(`The handle of ${id} is not on screen`);
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + by, y, { steps: 5 });
  await window.mouse.up();
}

test("resizes every side panel by dragging its edge and remembers the widths", async () => {
  const userData = mkdtempSync(join(tmpdir(), "kowhai-e2e-panels-"));
  copyFileSync(fixture("review-library.kowhai"), join(userData, "library.kowhai"));
  const first = await launch(userData);
  const { window } = first;

  expect(await panelWidth(window, "folders")).toBe(232);
  await drag(window, "folders", 80);
  expect(await panelWidth(window, "folders")).toBe(312);
  await drag(window, "folders", -900);
  expect(await panelWidth(window, "folders")).toBe(160);
  await window.getByTestId("panel-resize-folders").press("ArrowRight");
  expect(await panelWidth(window, "folders")).toBe(170);

  await window.getByTestId("nav-notes").click();
  await window.getByTestId("notes-paper").first().click();
  await expect(window.getByTestId("note-editor")).toBeVisible();
  await drag(window, "notes-papers", 40);
  expect(await panelWidth(window, "notes-papers")).toBe(300);
  await drag(window, "notes-quotes", -60);
  expect(await panelWidth(window, "notes-quotes")).toBe(380);

  await window.getByTestId("nav-review").click();
  await expect(window.getByTestId("review-quote")).toBeVisible();
  await drag(window, "review-quote", -100);
  expect(await panelWidth(window, "review-quote")).toBe(420);

  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
  const viewer = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  await drag(window, "reader-annotations", -120);
  expect(await panelWidth(window, "reader-annotations")).toBe(408);
  await drag(window, "reader-annotations", 40);
  expect(await panelWidth(window, "reader-annotations")).toBe(368);
  await window.screenshot({ path: test.info().outputPath("side-panels-reader.png") });

  await window.getByTestId("nav-library").click();
  await window.getByTestId("agent-panel-toggle").click();
  const agentBefore = await panelWidth(window, "agent");
  await drag(window, "agent", 100);
  expect(Math.abs((await panelWidth(window, "agent")) - (agentBefore - 100))).toBeLessThanOrEqual(1);
  const agentAfter = await panelWidth(window, "agent");
  await window.screenshot({ path: test.info().outputPath("side-panels-library.png") });
  await first.app.close();

  const second = await launch(userData);
  expect(await panelWidth(second.window, "folders")).toBe(170);
  await second.window.getByTestId("agent-panel-toggle").click();
  expect(await panelWidth(second.window, "agent")).toBe(agentAfter);
  await second.window.getByTestId("panel-resize-folders").dblclick();
  await expect.poll(() => panelWidth(second.window, "folders")).toBe(232);
  await second.app.close();
});
