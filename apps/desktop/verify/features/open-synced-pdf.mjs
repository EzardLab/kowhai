import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/sample-paper.pdf");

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

async function launch(userDataDir, syncFolder) {
  const env = { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function syncNow(window) {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  return waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
}

async function readFromLibrary(window) {
  await showAllPapers(window);
  await window.getByRole("button", { name: /sample-paper/u }).click();
  await window.getByTestId("paper-read").click();
}

export async function openSyncedPdfFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-open-synced-"));
  const shared = join(root, "shared");
  const dirA = join(root, "a");
  const dirB = join(root, "b");
  const stored = `${createHash("sha256").update(readFileSync(paperFile)).digest("hex")}.pdf`;
  const shots = [];
  let current;
  try {
    current = await launch(dirA, shared);
    await current.window.getByTestId("nav-reader").click();
    await current.window.getByTestId("open-pdf").setInputFiles(paperFile);
    await current.window.getByTestId("open-pdf-name").waitFor({ state: "visible", timeout: 15_000 });
    const keptOnA = await waitFor(async () => existsSync(join(dirA, "papers", stored)));
    const syncedA = await syncNow(current.window);
    await current.app.close();

    current = await launch(dirA, shared);
    await current.window.getByTestId("nav-reader").click();
    const reopenedOnA = await waitFor(async () => (await current.window.getByTestId("open-pdf-name").textContent()) === "sample-paper.pdf");
    await current.app.close();

    current = await launch(dirB, shared);
    const syncedB = await syncNow(current.window);
    const arrivedOnB = await waitFor(async () => existsSync(join(dirB, "papers", stored)));
    await current.window.getByTestId("nav-reader").click();
    const shelf = current.window.getByTestId("reader-shelf-paper");
    const shelfListed = await waitFor(async () => ((await shelf.first().textContent()) ?? "").includes("sample-paper"));
    shots.push(await evidence.screenshot(current.window, "open-synced-reader-shelf.png"));
    await showAllPapers(current.window);
    const listedOnB = await waitFor(() => current.window.getByRole("button", { name: /sample-paper/u }).isVisible());
    await rm(join(dirB, "papers", stored));
    await readFromLibrary(current.window);
    const noticeShown = await waitFor(async () => ((await current.window.getByTestId("reader-notice").textContent()) ?? "").includes("還沒同步到這台電腦"));
    const noFrameYet = (await current.window.getByTestId("reader-frame").count()) === 0;
    shots.push(await evidence.screenshot(current.window, "open-synced-not-here.png"));

    const syncedAgain = await syncNow(current.window);
    const backOnB = await waitFor(async () => existsSync(join(dirB, "papers", stored)));
    await readFromLibrary(current.window);
    const nameShown = await waitFor(async () => (await current.window.getByTestId("open-pdf-name").textContent()) === "sample-paper.pdf");
    const textShown = await waitFor(
      () =>
        current.window
          .frameLocator('[data-testid="reader-frame"]')
          .frameLocator('iframe[src*="viewer.html"]')
          .locator(".textLayer span")
          .first()
          .isVisible(),
      30_000,
    );
    const noticeGone = (await current.window.getByTestId("reader-notice").count()) === 0;
    const errors = await current.window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(current.window, "open-synced-opened.png"));

    return {
      checks: [
        { name: "A keeps the opened PDF and syncs it", pass: keptOnA && syncedA, actual: { keptOnA, syncedA } },
        { name: "after a restart, the reader opens the last paper again without the file picker", pass: reopenedOnA },
        { name: "after a sync, B lists the paper and has its PDF in the papers folder", pass: syncedB && arrivedOnB && listedOnB, actual: { syncedB, arrivedOnB, listedOnB } },
        { name: "B has opened no paper yet, so its empty reader lists the synced one", pass: shelfListed },
        { name: "with the PDF missing on B, 開始閱讀 says it is not synced to this computer and opens nothing", pass: noticeShown && noFrameYet, actual: { noticeShown, noFrameYet } },
        { name: "after the next sync, 開始閱讀 opens the paper's PDF in the reader", pass: syncedAgain && backOnB && nameShown && textShown && noticeGone, actual: { syncedAgain, backOnB, nameShown, textShown, noticeGone } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
