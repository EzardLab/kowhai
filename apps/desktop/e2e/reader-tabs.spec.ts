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
    await expect(window.getByTestId("home-tab")).toHaveCount(0);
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

test("the rail goes back from a paper: papers open from the library, closing the last tab goes back, and tabs come back after a restart", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-home-tab-"));
  const launch = () => electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  let app = await launch();
  try {
    let window = await app.firstWindow();
    await wideWindow(app, window);
    await expect(window.getByTestId("nav-reader")).toHaveCount(0);
    await expect(window.getByTestId("home-tab")).toHaveCount(0);
    await expect(window.getByTestId("nav-library")).toHaveAttribute("aria-current", "page");
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");
    await expect(window.getByTestId("nav-library")).not.toHaveAttribute("aria-current", "page");

    await window.getByTestId("nav-library").click();
    await expect(window.getByTestId("library-screen")).toBeVisible();
    await expect(window.getByTestId("reader-screen")).toBeHidden();
    await expect(window.getByTestId("reader-panel-toggle")).toBeHidden();
    await window.screenshot({ path: test.info().outputPath("home-tab.png") });
    await window.getByTestId("library-search").fill("eight");
    await window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u }).click();
    await window.getByTestId("paper-read").click();
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await window.getByTestId("nav-library").click();
    await expect(window.getByTestId("library-search")).toHaveValue("eight");
    await expect(window.getByTestId("library-row")).toHaveCount(1);
    await expect(window.getByTestId("paper-detail")).toBeVisible();
    await window.getByTestId("paper-read").click();
    await expect(window.getByTestId("reader-tab")).toHaveCount(2);

    await window.getByTestId("nav-import").click();
    await expect(window.getByTestId("view-import")).toBeVisible();
    await select(window, "sample-paper.pdf");
    await shownText(window);
    await window.getByTestId("nav-import").click();
    await expect(window.getByTestId("view-import")).toBeVisible();
    await app.close();

    app = await launch();
    window = await app.firstWindow();
    await wideWindow(app, window);
    await expect(window.getByTestId("view-import")).toBeVisible();
    await expect(window.getByTestId("reader-tab")).toHaveText(["eight-page-paper.pdf", "sample-paper.pdf"]);
    await select(window, "eight-page-paper.pdf");
    await shownText(window);

    await tabOf(window, "eight-page-paper.pdf").getByTestId("reader-tab-close").click();
    await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
    await shownText(window);
    await tabOf(window, "sample-paper.pdf").getByRole("tab").click({ button: "middle" });
    await expect(window.getByTestId("reader-tab")).toHaveCount(0);
    await expect(window.getByTestId("view-import")).toBeVisible();
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("double-clicking a paper in the library opens it in a new tab", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-double-click-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");
    await tabOf(window, "eight-page-paper.pdf").getByTestId("reader-tab-close").click();
    await expect(window.getByTestId("reader-tab")).toHaveCount(1);

    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u }).dblclick();
    await expect(window.getByTestId("reader-tab")).toHaveText(["sample-paper.pdf", "eight-page-paper.pdf"]);
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await shownText(window);

    await window.getByTestId("nav-library").click();
    await expect(window.getByTestId("paper-detail")).toBeVisible();
    await expect(window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u })).toHaveAttribute("aria-expanded", "true");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("double-clicking a paper opens it even when its first click moves the line", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-double-click-moves-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 600));
    await expect.poll(() => window.evaluate<number>("innerHeight")).toBe(600);
    const tabs = window.getByTestId("reader-tab");
    const row = (name: RegExp) => window.getByTestId("library-rows").getByRole("button", { name });
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");
    await tabOf(window, "eight-page-paper.pdf").getByTestId("reader-tab-close").click();
    await expect(tabs).toHaveCount(1);

    await window.getByTestId("nav-library").click();
    await row(/eight-page-paper/u).click();
    await expect(window.getByTestId("paper-detail")).toBeVisible();
    const scrolledDown = await window.evaluate<number>(`(() => {
      const list = document.querySelector(".library-list");
      list.scrollTop = list.scrollHeight;
      return list.scrollTop;
    })()`);
    expect(scrolledDown).toBeGreaterThan(40);
    await row(/eight-page-paper/u).dblclick();
    await expect(tabs).toHaveText(["sample-paper.pdf", "eight-page-paper.pdf"]);
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");

    await tabOf(window, "eight-page-paper.pdf").getByTestId("reader-tab-close").click();
    await expect(tabs).toHaveCount(1);
    await window.getByTestId("nav-library").click();
    await row(/sample-paper/u).click();
    await expect(row(/sample-paper/u)).toHaveAttribute("aria-expanded", "true");
    await row(/eight-page-paper/u).dblclick();
    await expect(tabs).toHaveText(["sample-paper.pdf", "eight-page-paper.pdf"]);
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await window.getByTestId("nav-library").click();
    await expect(row(/eight-page-paper/u)).toHaveAttribute("aria-expanded", "true");
    await expect(row(/sample-paper/u)).toHaveAttribute("aria-expanded", "false");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("Ctrl+Tab goes round the tabs and Ctrl+W closes one, also from inside the PDF", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-tab-keys-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const name = window.getByTestId("open-pdf-name");
    const close = process.platform === "darwin" ? "Meta+KeyW" : "Control+KeyW";
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");

    const line = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first();
    await line.click();
    await window.keyboard.press("Control+Tab");
    await expect(window.getByTestId("library-screen")).toBeVisible();
    await window.keyboard.press("Control+Tab");
    await expect(name).toHaveText("eight-page-paper.pdf");
    await window.keyboard.press("Control+Tab");
    await expect(name).toHaveText("sample-paper.pdf");
    await window.keyboard.press("Control+Shift+Tab");
    await expect(name).toHaveText("eight-page-paper.pdf");

    await line.click();
    await window.keyboard.press("Control+Tab");
    await expect(name).toHaveText("sample-paper.pdf");
    await line.click();
    await window.keyboard.press(close);
    await expect(window.getByTestId("reader-tab")).toHaveCount(1);
    await expect(name).toHaveText("eight-page-paper.pdf");
    await window.keyboard.press(close);
    await expect(window.getByTestId("reader-tab")).toHaveCount(0);
    await expect(window.getByTestId("library-screen")).toBeVisible();
    await window.keyboard.press(close);
    await expect(window.getByTestId("library-screen")).toBeVisible();
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
