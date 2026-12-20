import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const longPaper = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const shortPaper = join(appDir, "e2e/fixtures/sample-paper.pdf");

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

const nameShown = (window) => window.getByTestId("open-pdf-name").textContent({ timeout: 2_000 });
const pageIs = (window, page) => waitFor(async () => (await window.getByTestId("reader-page").getAttribute("data-page", { timeout: 2_000 })) === page, 30_000);
const textShown = (window) =>
  waitFor(() => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(), 30_000);
const tabOf = (window, name) => window.getByTestId("reader-tab").filter({ hasText: name });
const loaded = (window, name) => tabOf(window, name).getAttribute("data-loaded");

async function open(window, name, file) {
  await window.getByTestId("open-pdf").setInputFiles(file);
  return (await waitFor(async () => (await nameShown(window)) === name)) && (await textShown(window));
}

async function copyOfShortPaper(name) {
  return { name, mimeType: "application/pdf", buffer: Buffer.concat([await readFile(shortPaper), Buffer.from(`\n% ${name}\n`)]) };
}

export async function readerTabsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-tabs-"));
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const shots = [];
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const tabs = window.getByTestId("reader-tab");

    const firstOpened = await open(window, "eight-page-paper.pdf", longPaper);
    for (let step = 0; step < 4; step += 1) {
      await window.frameLocator('[data-testid="reader-frame"]').getByTitle("Next Page").click();
    }
    const onFive = await pageIs(window, "5");
    const secondOpened = await open(window, "sample-paper.pdf", shortPaper);
    const twoTabs = await tabs.count();
    await tabOf(window, "eight-page-paper.pdf").getByRole("tab").click();
    const stillOnFive = await pageIs(window, "5");
    shots.push(await evidence.screenshot(window, "reader-tabs-two.png"));

    await open(window, "third.pdf", await copyOfShortPaper("third.pdf"));
    await open(window, "fourth.pdf", await copyOfShortPaper("fourth.pdf"));
    const shortUnloaded = (await loaded(window, "sample-paper.pdf")) === "false";
    const loadedCount = await window.locator('[data-testid="reader-tab"][data-loaded="true"]').count();
    shots.push(await evidence.screenshot(window, "reader-tabs-four.png"));
    await tabOf(window, "sample-paper.pdf").getByRole("tab").click();
    const shortBack = await textShown(window);
    const longUnloaded = (await loaded(window, "eight-page-paper.pdf")) === "false";
    await tabOf(window, "eight-page-paper.pdf").getByRole("tab").click();
    const longBackOnFive = (await textShown(window)) && (await pageIs(window, "5"));

    await window.getByTestId("nav-library").click();
    const railBack = await waitFor(() => window.getByTestId("library-screen").isVisible());
    const noHomeTab = (await window.getByTestId("home-tab").count()) === 0;
    shots.push(await evidence.screenshot(window, "reader-tabs-library.png"));
    await window.getByTestId("library-search").fill("eight");
    await window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u }).click();
    await window.getByTestId("paper-read").click();
    const goesToOpenTab = (await waitFor(async () => (await nameShown(window)) === "eight-page-paper.pdf")) && (await tabs.count()) === 4;
    await window.getByTestId("nav-library").click();
    const searchKept = await waitFor(async () => (await window.getByTestId("library-search").inputValue()) === "eight" && (await window.getByTestId("paper-detail").isVisible()));
    shots.push(await evidence.screenshot(window, "reader-tabs-library-kept.png"));
    await window.getByTestId("paper-read").click();
    await textShown(window);
    await window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().click();
    await window.keyboard.press("Control+Tab");
    const nextByKey = await waitFor(async () => (await nameShown(window)) === "sample-paper.pdf");
    await window.keyboard.press("Control+Shift+Tab");
    const backByKey = await waitFor(async () => (await nameShown(window)) === "eight-page-paper.pdf");
    await window.keyboard.press(process.platform === "darwin" ? "Meta+KeyW" : "Control+KeyW");
    const closedByKey = await waitFor(async () => (await tabs.count()) === 3);
    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u }).dblclick();
    const openedByDoubleClick = (await waitFor(async () => (await nameShown(window)) === "eight-page-paper.pdf" && (await tabs.count()) === 4)) && (await textShown(window));
    shots.push(await evidence.screenshot(window, "reader-tabs-double-click.png"));
    while ((await tabs.count()) > 0) {
      await tabs.first().getByTestId("reader-tab-close").click();
    }
    const backInLibrary = await waitFor(() => window.getByTestId("library-screen").isVisible());
    const errors = await window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "two papers open in two tabs", pass: firstOpened && onFive && secondOpened && twoTabs === 2, actual: { firstOpened, onFive, secondOpened, twoTabs } },
        { name: "switching back shows the paper on the page it was on", pass: stillOnFive },
        { name: "with four tabs, three papers stay loaded and the least recently used one is not", pass: shortUnloaded && loadedCount === 3, actual: { shortUnloaded, loadedCount } },
        { name: "a tab that was unloaded loads again at its page", pass: shortBack && longUnloaded && longBackOnFive, actual: { shortBack, longUnloaded, longBackOnFive } },
        { name: "the rail's 書庫 goes back from a paper (no library tab in the top bar), its 開始閱讀 goes to the open tab, and closing the last paper goes back to it", pass: railBack && noHomeTab && goesToOpenTab && backInLibrary, actual: { railBack, noHomeTab, goesToOpenTab, backInLibrary } },
        { name: "coming back to the library keeps the search and the open paper", pass: searchKept },
        { name: "Ctrl+Tab from inside the PDF goes to the next tab, Ctrl+Shift+Tab back, and Ctrl+W closes the tab", pass: nextByKey && backByKey && closedByKey, actual: { nextByKey, backByKey, closedByKey } },
        { name: "double-clicking a paper in the library opens it in a new tab", pass: openedByDoubleClick },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
