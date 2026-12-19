import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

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

async function launch(userDataDir) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false), 30_000);
  return { app, window };
}

const bounds = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds());
const screenOf = (window) => window.getByTestId("app-root").getAttribute("data-screen");
const pageIs = (window, page) =>
  waitFor(async () => (await window.getByTestId("reader-page").getAttribute("data-page", { timeout: 2_000 })) === page, 30_000);
const paperIsOpen = (window) =>
  waitFor(async () => (await window.getByTestId("open-pdf-name").textContent({ timeout: 2_000 })) === "eight-page-paper.pdf");

export async function lastPlaceFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-last-place-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const startsInLibrary = (await screenOf(current.window)) === "library";
    await current.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setBounds({ x: 60, y: 60, width: 1120, height: 700 });
    });
    const sized = await waitFor(async () => (await bounds(current.app)).width === 1120);
    await current.window.getByTestId("nav-reader").click();
    await current.window.getByTestId("open-pdf").setInputFiles(paperFile);
    const reader = current.window.frameLocator('[data-testid="reader-frame"]');
    await reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().waitFor({ state: "visible", timeout: 30_000 });
    await reader.getByTitle("Next Page").click();
    await reader.getByTitle("Next Page").click();
    const onThree = await pageIs(current.window, "3");
    const left = await bounds(current.app);
    shots.push(await evidence.screenshot(current.window, "last-place-left.png"));
    await current.app.close();

    current = await launch(userDataDir);
    const backInReader = (await screenOf(current.window)) === "reader";
    const paperBack = await paperIsOpen(current.window);
    const backOnThree = await pageIs(current.window, "3");
    const back = await bounds(current.app);
    shots.push(await evidence.screenshot(current.window, "last-place-reader.png"));
    await current.window.getByTestId("nav-library").click();
    await current.window.getByTestId("nav-unfiled").click();
    await current.window.getByTestId("folder-collapse").click();
    await waitFor(async () => (await current.window.getByTestId("folder-column").count()) === 0);
    await current.app.close();

    current = await launch(userDataDir);
    const crumb = await current.window.getByTestId("app-crumb").textContent();
    const columnStaysHidden = (await current.window.getByTestId("folder-column").count()) === 0;
    shots.push(await evidence.screenshot(current.window, "last-place-library.png"));
    await current.window.getByTestId("nav-reader").click();
    const opensOnVisit = (await paperIsOpen(current.window)) && (await pageIs(current.window, "3"));
    const errors = await current.window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "a new profile starts in the library", pass: startsInLibrary },
        { name: "after a restart the app is back in the reader with the same paper on page 3", pass: onThree && backInReader && paperBack && backOnThree, actual: { onThree, backInReader, paperBack, backOnThree } },
        { name: "the window has the size it was closed with", pass: sized && back.width === left.width && back.height === left.height, actual: { left, back } },
        { name: "after leaving from 未分類 with the folder column closed, both are as they were left", pass: crumb === "書庫 / 未分類" && columnStaysHidden, actual: { crumb, columnStaysHidden } },
        { name: "閱讀器 then opens the last paper where it was left", pass: opensOnVisit },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
