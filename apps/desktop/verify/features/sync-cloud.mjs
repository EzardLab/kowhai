import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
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

async function startCloud() {
  const script = fileURLToPath(import.meta.resolve("@kowhai/sync-worker/local-cloud-server"));
  const child = spawn(process.execPath, [script], { stdio: ["pipe", "pipe", "inherit"] });
  const exited = new Promise((done) => {
    child.once("exit", done);
  });
  const lines = createInterface({ input: child.stdout });
  const first = await new Promise((done, fail) => {
    lines.once("line", done);
    child.once("exit", (code) => {
      fail(new Error(`The local Kowhai cloud stopped before it was ready (exit ${String(code)})`));
    });
  });
  lines.close();
  const [baseUrl, token] = first.split(" ");
  return {
    baseUrl,
    token,
    stop: async () => {
      child.stdin.end();
      await exited;
    },
  };
}

async function launch(userDataDir, cloud, token) {
  const env = { ...process.env, KOWHAI_SYNC_URL: cloud.baseUrl, KOWHAI_SYNC_TOKEN: token, KOWHAI_SYNC_LIBRARY: "verify", KOWHAI_SYNC_INTERVAL_MS: "1000" };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("test-note").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => window.getByTestId("test-note").isEnabled());
  return { app, window };
}

async function typeNote(window, text) {
  await window.getByTestId("test-note").fill(text);
  return waitFor(async () => (await window.evaluate(() => globalThis.kowhai.library.getNote())) === text);
}

async function syncNow(window) {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  return waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
}

export async function syncCloudFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-cloud-"));
  const dirA = join(root, "a");
  const dirB = join(root, "b");
  const stored = `${createHash("sha256").update(readFileSync(paperFile)).digest("hex")}.pdf`;
  const cloud = await startCloud();
  const opened = [];
  const open = async (dir, token = cloud.token) => {
    const profile = await launch(dir, cloud, token);
    opened.push(profile.app);
    return profile;
  };
  try {
    const a = await open(dirA);
    const remoteText = await a.window.getByTestId("sync-remote").textContent();
    const mode = await a.window.getByTestId("sync-status").getAttribute("data-mode");
    const googleRows = await a.window.getByTestId("google-account").count();
    await a.window.getByTestId("open-pdf").setInputFiles(paperFile);
    await a.window.getByTestId("open-pdf-name").waitFor({ state: "visible", timeout: 15_000 });
    const keptOnA = await waitFor(async () => existsSync(join(dirA, "papers", stored)));
    await a.window.getByTestId("nav-sync").click();
    const typedA = await typeNote(a.window, "typed on A");
    const syncedA = await syncNow(a.window);

    const b = await open(dirB);
    const syncedB = await syncNow(b.window);
    const noteOnB = await b.window.getByTestId("test-note").inputValue();
    const pdfOnB = await waitFor(async () => existsSync(join(dirB, "papers", stored)));
    const sameBytes = pdfOnB && readFileSync(join(dirB, "papers", stored)).equals(readFileSync(paperFile));
    const statusB = await b.window.getByTestId("sync-status").textContent();

    await typeNote(b.window, "typed on A, then B");
    const autoOnA = await waitFor(async () => (await a.window.getByTestId("test-note").inputValue()) === "typed on A, then B");
    const shotA = await evidence.screenshot(a.window, "sync-cloud-a.png");
    const shotB = await evidence.screenshot(b.window, "sync-cloud-b.png");

    const wrong = await open(join(root, "wrong-token"), "not-the-local-cloud-token");
    await wrong.window.getByTestId("sync-now").click();
    const refused = await waitFor(async () => (await wrong.window.getByTestId("sync-status").getAttribute("data-state")) === "failed");
    const problem = await wrong.window.getByTestId("sync-status").getAttribute("data-problem");
    const refusedText = await wrong.window.getByTestId("sync-status").textContent();
    const wrongGoogleRows = await wrong.window.getByTestId("google-account").count();
    const shotWrong = await evidence.screenshot(wrong.window, "sync-cloud-wrong-token.png");

    return {
      checks: [
        { name: "the sync screen says it syncs to the Kowhai cloud", pass: remoteText === "同步到 Kowhai 雲端（開發測試用）" && mode === "cloud", actual: { remoteText, mode } },
        { name: "no Google sign-in row while the cloud is used", pass: googleRows === 0 && wrongGoogleRows === 0, actual: { googleRows, wrongGoogleRows } },
        { name: "A keeps the PDF, types the note and syncs", pass: keptOnA && typedA && syncedA, actual: { keptOnA, typedA, syncedA } },
        { name: "B gets A's note after one sync", pass: syncedB && noteOnB === "typed on A", actual: { syncedB, noteOnB } },
        { name: "B gets the same PDF bytes and the status says it synced", pass: sameBytes && statusB?.startsWith("已同步") === true, actual: { pdfOnB, sameBytes, statusB } },
        { name: "A gets B's next edit without pressing sync", pass: autoOnA },
        { name: "a wrong token reads as a token problem, not a Google sign-in", pass: refused && problem === "cloud-token" && refusedText === "Kowhai 雲端不接受這個同步金鑰，請檢查 KOWHAI_SYNC_TOKEN", actual: { refused, problem, refusedText } },
      ],
      screenshots: [shotA, shotB, shotWrong],
    };
  } finally {
    await Promise.all(opened.map((app) => app.close().catch(() => app.process().kill())));
    await cloud.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
