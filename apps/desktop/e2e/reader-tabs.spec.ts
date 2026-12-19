import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

async function shownText(window: Page) {
  const viewer = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
}

async function openFile(window: Page, name: string) {
  await window.getByTestId("open-pdf").setInputFiles(fixture(name));
  await expect(window.getByTestId("open-pdf-name")).toHaveText(name);
  await shownText(window);
}

async function openCopy(window: Page, name: string) {
  const copy = Buffer.concat([await readFile(fixture("sample-paper.pdf")), Buffer.from(`\n% ${name}\n`)]);
  await window.getByTestId("open-pdf").setInputFiles({ name, mimeType: "application/pdf", buffer: copy });
  await expect(window.getByTestId("open-pdf-name")).toHaveText(name);
  await shownText(window);
}

const tabOf = (window: Page, name: string) => window.getByTestId("reader-tab").filter({ hasText: name });
const select = (window: Page, name: string) => tabOf(window, name).getByRole("tab").click();

test("keeps several papers open in tabs, each at its own page", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-tabs-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const page = window.getByTestId("reader-page");
    const tabs = window.getByTestId("reader-tab");
    await window.getByTestId("nav-reader").click();

    await openFile(window, "eight-page-paper.pdf");
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    for (let step = 0; step < 4; step += 1) {
      await reader.getByTitle("Next Page").click();
    }
    await expect(page).toHaveAttribute("data-page", "5");

    await openFile(window, "sample-paper.pdf");
    await expect(tabs).toHaveCount(2);
    await expect(page).toHaveAttribute("data-page", "1");
    await select(window, "eight-page-paper.pdf");
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await expect(page).toHaveAttribute("data-page", "5");
    await expect(window.getByTestId("app-crumb")).toHaveText("閱讀器 / eight-page-paper.pdf");
    await window.screenshot({ path: test.info().outputPath("reader-tabs.png") });

    await window.getByTestId("open-pdf").setInputFiles(fixture("sample-paper.pdf"));
    await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
    await expect(tabs).toHaveCount(2);
    await select(window, "eight-page-paper.pdf");

    await openCopy(window, "third.pdf");
    await openCopy(window, "fourth.pdf");
    await expect(tabs).toHaveCount(4);
    await expect(tabOf(window, "sample-paper.pdf")).toHaveAttribute("data-loaded", "false");
    await expect(tabOf(window, "eight-page-paper.pdf")).toHaveAttribute("data-loaded", "true");

    await select(window, "sample-paper.pdf");
    await shownText(window);
    await expect(tabOf(window, "eight-page-paper.pdf")).toHaveAttribute("data-loaded", "false");
    await select(window, "eight-page-paper.pdf");
    await shownText(window);
    await expect(page).toHaveAttribute("data-page", "5", { timeout: 30_000 });
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("closes tabs, opens the new tab page and stays empty after the last tab closes", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-close-tabs-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const tabs = window.getByTestId("reader-tab");
    await window.getByTestId("nav-reader").click();
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");

    await window.getByTestId("reader-tab-new").click();
    await expect(window.getByTestId("reader-empty")).toBeVisible();
    await expect(window.getByTestId("reader-frame")).toHaveCount(0);
    await window.screenshot({ path: test.info().outputPath("reader-new-tab.png") });
    await window.getByTestId("reader-shelf-paper").filter({ hasText: "eight-page-paper" }).click();
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await expect(tabs).toHaveCount(2);

    await tabOf(window, "eight-page-paper.pdf").getByTestId("reader-tab-close").click();
    await expect(tabs).toHaveCount(1);
    await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
    await shownText(window);

    await tabOf(window, "sample-paper.pdf").getByRole("tab").click({ button: "middle" });
    await expect(tabs).toHaveCount(0);
    await expect(window.getByTestId("reader-empty")).toBeVisible();
    await window.getByTestId("nav-library").click();
    await window.getByTestId("nav-reader").click();
    await expect(window.getByTestId("reader-empty")).toBeVisible();
    await expect(window.getByTestId("app-crumb")).toHaveText("閱讀器");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
