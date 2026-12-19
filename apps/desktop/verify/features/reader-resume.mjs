import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const longPaper = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const otherPaper = join(appDir, "e2e/fixtures/sample-paper.pdf");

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
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

const reader = (window) => window.frameLocator('[data-testid="reader-frame"]');
const viewer = (window) => reader(window).frameLocator('iframe[src*="viewer.html"]');

async function open(window, file) {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(file);
  return waitFor(() => viewer(window).locator(".textLayer span").first().isVisible(), 30_000);
}

async function shownPage(window) {
  return window.getByTestId("reader-page").getAttribute("data-page", { timeout: 2_000 }).catch(() => null);
}

async function pageWidth(window, page) {
  const box = await viewer(window).locator(`.page[data-page-number="${String(page)}"]`).boundingBox();
  return box === null ? 0 : Math.round(box.width);
}

export async function readerResumeFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-resume-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const opened = await open(current.window, longPaper);
    const startWidth = await pageWidth(current.window, 1);
    await reader(current.window).getByTitle("Zoom In").click();
    await reader(current.window).getByTitle("Zoom In").click();
    const zoomed = await waitFor(async () => (await pageWidth(current.window, 1)) > startWidth * 1.1);
    for (let step = 0; step < 4; step += 1) {
      await reader(current.window).getByTitle("Next Page").click();
    }
    const onFive = await waitFor(async () => (await shownPage(current.window)) === "5");
    const leftWidth = await pageWidth(current.window, 5);
    const saved = await waitFor(async () =>
      ((await current.window.evaluate(() => globalThis.localStorage.getItem("kowhai.reader.views"))) ?? "").includes('"pageIndex":4'),
    );
    shots.push(await evidence.screenshot(current.window, "reader-resume-left.png"));
    await current.app.close();

    current = await launch(userDataDir);
    const reopened = await waitFor(() => viewer(current.window).locator(".textLayer span").first().isVisible(), 30_000);
    const backOnFive = await waitFor(async () => (await shownPage(current.window)) === "5");
    const backWidth = await pageWidth(current.window, 5);
    shots.push(await evidence.screenshot(current.window, "reader-resume-reopened.png"));
    const otherOpened = await open(current.window, otherPaper);
    const otherOnOne = await waitFor(async () => (await shownPage(current.window)) === "1");
    await open(current.window, longPaper);
    const switchedBack = await waitFor(async () => (await shownPage(current.window)) === "5");
    const errors = await current.window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "the eight-page paper opens, zooms in and goes to page 5", pass: opened && zoomed && onFive, actual: { opened, startWidth, leftWidth, onFive } },
        { name: "the reader remembers page 5 of that paper", pass: saved },
        { name: "after a restart the paper opens by itself on page 5 at the same zoom", pass: reopened && backOnFive && Math.abs(backWidth - leftWidth) < 2, actual: { backOnFive, leftWidth, backWidth } },
        { name: "another paper still opens on its first page", pass: otherOpened && otherOnOne },
        { name: "switching back to the eight-page paper returns to page 5", pass: switchedBack },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
