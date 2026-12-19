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
  await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1200, 800));
  const sized = await waitFor(async () => (await window.evaluate(() => globalThis.innerWidth)) === 1200);
  return { app, window, sized };
}

const reader = (window) => window.frameLocator('[data-testid="reader-frame"]');

async function open(window) {
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("open-pdf").setInputFiles(paperFile);
  return paperShown(window);
}

function paperShown(window) {
  return waitFor(() => reader(window).frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(), 30_000);
}

async function pdfWidth(window) {
  const box = await reader(window).locator('iframe[src*="viewer.html"]').boundingBox();
  return box === null ? 0 : Math.round(box.width);
}

async function overflow(window) {
  const frame = window.frames().find((each) => each.url().includes("reader.html"));
  return frame === undefined
    ? -1
    : frame.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
}

export async function readerLayoutFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-layout-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const sized = current.sized;
    const width = await current.window.evaluate(() => globalThis.innerWidth);
    const opened = await open(current.window);
    const toolbarFits = sized && (await waitFor(async () => (await overflow(current.window)) === 0));
    const sidebarClosed = !(await reader(current.window).locator(".sidebar-content").isVisible());
    const crowded = await pdfWidth(current.window);
    shots.push(await evidence.screenshot(current.window, "reader-layout-default.png"));
    await current.window.getByTestId("reader-panel-toggle").click();
    const panelHidden = await waitFor(async () => !(await current.window.getByTestId("reader-panel").isVisible()));
    await reader(current.window).getByTitle("Toggle Sidebar").click();
    const sidebarOpened = await waitFor(() => reader(current.window).locator(".sidebar-content").isVisible());
    const thumbnailsFirst = (await reader(current.window).locator("#viewThumbnail").getAttribute("aria-selected")) === "true";
    const noSecondList = !(await reader(current.window).locator("#viewAnnotations").isVisible());
    const withSidebar = await pdfWidth(current.window);
    shots.push(await evidence.screenshot(current.window, "reader-layout-thumbnails.png"));
    await reader(current.window).getByTitle("Toggle Sidebar").click();
    const sidebarHidden = await waitFor(async () => !(await reader(current.window).locator(".sidebar-content").isVisible()));
    const roomy = await pdfWidth(current.window);
    const saved = await waitFor(async () =>
      ((await current.window.evaluate(() => globalThis.localStorage.getItem("kowhai.reader.layout"))) ?? "").includes('"panelOpen":false'),
    );
    await current.app.close();

    current = await launch(userDataDir);
    const reopened = current.sized && (await paperShown(current.window));
    const stillHidden =
      (await waitFor(async () => !(await current.window.getByTestId("reader-panel").isVisible()))) &&
      !(await reader(current.window).locator(".sidebar-content").isVisible());
    const sameRoom = await waitFor(async () => Math.abs((await pdfWidth(current.window)) - roomy) < 2);
    shots.push(await evidence.screenshot(current.window, "reader-layout-roomy.png"));
    await current.window.getByTestId("reader-panel-toggle").click();
    const panelBack = await waitFor(() => current.window.getByTestId("reader-panel").isVisible());
    const errors = await current.window.getByTestId("reader-error").count();

    return {
      checks: [
        { name: "a fresh profile opens the paper with the annotation panel and zotero/reader's sidebar closed, and the reader toolbar fits in a 1200px window", pass: opened && sidebarClosed && toolbarFits, actual: { width, sidebarClosed, toolbarFits } },
        { name: "zotero/reader's sidebar opens on thumbnails and has no second annotation list (the 標註 panel is the only one)", pass: sidebarOpened && thumbnailsFirst && noSecondList, actual: { sidebarOpened, thumbnailsFirst, noSecondList } },
        { name: "收起標註欄 hides the panel and the page gets wider; closing the sidebar again gives the room back", pass: panelHidden && sidebarHidden && roomy > crowded + 200 && roomy > withSidebar + 150, actual: { crowded, withSidebar, roomy } },
        { name: "the layout is kept on this computer", pass: saved },
        { name: "after a restart both stay hidden and the page is as wide as before", pass: reopened && stillHidden && sameRoom },
        { name: "顯示標註欄 brings the panel back", pass: panelBack },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
