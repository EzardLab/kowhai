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
    await window.getByTestId("nav-reader").click();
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

    await window.getByTestId("reader-tab-new").click();
    const newPage = await window.getByTestId("reader-empty").isVisible();
    shots.push(await evidence.screenshot(window, "reader-tabs-new.png"));
    while ((await tabs.count()) > 0) {
      await tabs.first().getByTestId("reader-tab-close").click();
    }
    const emptyAfterClose = await window.getByTestId("reader-empty").isVisible();
    const errors = await window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "two papers open in two tabs", pass: firstOpened && onFive && secondOpened && twoTabs === 2, actual: { firstOpened, onFive, secondOpened, twoTabs } },
        { name: "switching back shows the paper on the page it was on", pass: stillOnFive },
        { name: "with four tabs, three papers stay loaded and the least recently used one is not", pass: shortUnloaded && loadedCount === 3, actual: { shortUnloaded, loadedCount } },
        { name: "a tab that was unloaded loads again at its page", pass: shortBack && longUnloaded && longBackOnFive, actual: { shortBack, longUnloaded, longBackOnFive } },
        { name: "開新分頁 shows the picker page, also after every tab is closed", pass: newPage && emptyAfterClose, actual: { newPage, emptyAfterClose } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
