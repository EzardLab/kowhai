import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtures = ["sample-paper.pdf", "eight-page-paper.pdf"].map((name) => join(appDir, "e2e/fixtures", name));
const padding = 96 * 1024 * 1024;

async function largeCopies(folder) {
  const copies = [];
  for (const [index, fixture] of fixtures.entries()) {
    const copy = join(folder, `large-${String(index + 1)}.pdf`);
    await writeFile(copy, Buffer.concat([readFileSync(fixture), Buffer.alloc(padding, 0x0a)]));
    copies.push(copy);
  }
  return copies;
}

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

function stored(path) {
  return `${createHash("sha256").update(readFileSync(path)).digest("hex")}.pdf`;
}

export async function syncProgressFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-sync-progress-"));
  const shared = join(root, "shared");
  const profile = join(root, "a");
  const paperFiles = await largeCopies(root);
  const env = { ...process.env, KOWHAI_SYNC_FOLDER: shared };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${profile}`], cwd: appDir, env });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
    await window.evaluate(() => globalThis.kowhai.sync.setAutoSync(false));
    const idle = await waitFor(async () => (await window.evaluate(() => globalThis.kowhai.sync.overview())).status.state !== "syncing", 30_000);
    await window.getByTestId("nav-reader").click();
    for (const file of paperFiles) {
      await window.getByTestId("open-pdf").setInputFiles(file);
    }
    const kept = await waitFor(async () => paperFiles.every((file) => existsSync(join(profile, "papers", stored(file)))), 60_000);

    await window.getByTestId("nav-sync").click();
    await window.getByTestId("sync-status").waitFor({ state: "visible", timeout: 5_000 });
    await window.evaluate(() => {
      const seen = [];
      const shown = [];
      Reflect.set(globalThis, "kowhaiVerifyProgress", { seen, shown });
      globalThis.kowhai.sync.onChanged((overview) => {
        const uploading = overview.status.uploading;
        if (uploading !== null) {
          seen.push(`${String(uploading.done)}/${String(uploading.total)}`);
        }
      });
      const status = globalThis.document.querySelector('[data-testid="sync-status"]');
      new globalThis.MutationObserver(() => {
        shown.push(status.textContent ?? "");
      }).observe(status, { childList: true, characterData: true, subtree: true });
    });
    await window.getByTestId("sync-now").click();
    const midway = await waitFor(async () => ((await window.getByTestId("sync-status").textContent()) ?? "").includes("上傳"), 30_000);
    const during = midway ? await evidence.screenshot(window, "sync-progress-uploading.png") : undefined;
    const synced = await waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok", 60_000);
    const { seen, shown } = await window.evaluate(() => Reflect.get(globalThis, "kowhaiVerifyProgress"));
    const counted = seen.join(" ") === "0/2 1/2 2/2";
    const onScreen = shown.some((text) => /同步中，上傳 [0-2]／共 2 個 PDF/u.test(text));
    const after = (await window.getByTestId("sync-status").textContent()) ?? "";
    const settled = after.includes("已同步") && after.includes("上傳 2 個 PDF") && !after.includes("同步中");
    const uploaded = paperFiles.every((file) => existsSync(join(shared, "papers", stored(file))));
    const screenshot = await evidence.screenshot(window, "sync-progress-done.png");

    return {
      checks: [
        { name: "with automatic sync off and no sync running, two PDFs opened in the reader are kept on this computer", pass: idle && kept, actual: { idle, kept } },
        { name: "during the sync, main reports each upload as it finishes: 0/2, 1/2, 2/2", pass: synced && counted, actual: { synced, seen } },
        { name: "the sync page shows 同步中，上傳 x／共 2 個 PDF while the PDFs go up", pass: onScreen, actual: shown },
        { name: "after the sync, the page says 已同步，上傳 2 個 PDF and both PDFs are in the sync folder", pass: settled && uploaded, actual: { after, uploaded } },
      ],
      screenshots: during === undefined ? [screenshot] : [during, screenshot],
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
