import { mkdtemp, rm } from "node:fs/promises";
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
const textShown = (window) =>
  waitFor(() => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(), 30_000);

async function open(window, name, file) {
  await window.getByTestId("open-pdf").setInputFiles(file);
  return (await waitFor(async () => (await nameShown(window)) === name)) && (await textShown(window));
}

const selectedName = (window) => window.locator('[data-testid="library-row"][data-selected="true"] [data-testid="library-row-title"]').allTextContents();
const detailShown = (window) => window.getByTestId("paper-detail").isVisible();

export async function libraryKeyboardFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-library-keys-"));
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const shots = [];
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const tabs = window.getByTestId("reader-tab");
    const opened = (await open(window, "eight-page-paper.pdf", longPaper)) && (await open(window, "sample-paper.pdf", shortPaper));
    while ((await tabs.count()) > 0) {
      await tabs.first().getByTestId("reader-tab-close").click();
    }
    const inLibrary = await waitFor(async () => (await window.getByTestId("library-row").count()) === 2);
    const rows = window.getByTestId("library-row");
    const firstName = (await rows.nth(0).getByTestId("library-row-title").textContent()) ?? "";
    const secondName = (await rows.nth(1).getByTestId("library-row-title").textContent()) ?? "";

    await window.keyboard.press("j");
    const firstSelected = JSON.stringify(await selectedName(window)) === JSON.stringify([firstName]) && (await detailShown(window));
    await window.keyboard.press("Space");
    const detailHidden = !(await detailShown(window)) && (await rows.nth(0).getAttribute("aria-expanded")) === "false";
    await window.keyboard.press("ArrowDown");
    const movedDown = JSON.stringify(await selectedName(window)) === JSON.stringify([secondName]);
    await window.keyboard.press("k");
    const movedUp = JSON.stringify(await selectedName(window)) === JSON.stringify([firstName]);
    await window.keyboard.press("Space");
    const detailBack = await detailShown(window);
    shots.push(await evidence.screenshot(window, "library-keyboard-details.png"));

    await window.keyboard.press("/");
    const searchFocused = await window.getByTestId("library-search").evaluate((input) => input === input.ownerDocument.activeElement);
    await window.keyboard.type("jk");
    const typed = await window.getByTestId("library-search").inputValue();
    shots.push(await evidence.screenshot(window, "library-keyboard-search.png"));
    await window.keyboard.press("Escape");
    const searchCleared = (await window.getByTestId("library-search").inputValue()) === "" && JSON.stringify(await selectedName(window)) === JSON.stringify([firstName]);
    await window.keyboard.press("Escape");
    const selectionCleared = (await selectedName(window)).length === 0;

    await window.keyboard.press("k");
    const lastName = JSON.stringify(await selectedName(window));
    await window.keyboard.press("Enter");
    const openedByEnter = lastName === JSON.stringify([secondName]) && (await waitFor(async () => (await tabs.count()) === 1)) && (await textShown(window));
    shots.push(await evidence.screenshot(window, "library-keyboard-enter.png"));
    const errors = await window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "two papers are in the library", pass: opened && inLibrary, actual: { opened, inLibrary } },
        { name: "j selects the first paper and shows its details", pass: firstSelected },
        { name: "Space hides the selected paper's details and shows them again", pass: detailHidden && detailBack, actual: { detailHidden, detailBack } },
        { name: "ArrowDown and k move the selection", pass: movedDown && movedUp, actual: { movedDown, movedUp } },
        { name: "/ focuses the search box and j, k type into it", pass: searchFocused && typed === "jk", actual: { searchFocused, typed } },
        { name: "Escape clears the search, then the selection", pass: searchCleared && selectionCleared, actual: { searchCleared, selectionCleared } },
        { name: "k from nothing selects the last paper and Enter opens it in a tab", pass: openedByEnter, actual: { lastName, secondName } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
