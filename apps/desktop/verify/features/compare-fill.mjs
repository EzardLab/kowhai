import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/compare/eight-page/stream.jsonl");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";

async function loadSeed() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const module = await server.ssrLoadModule(join(appDir, "e2e/seed-comparison.ts"));
    return module.writeEmptyComparisonLibrary;
  } finally {
    await server.close();
  }
}

async function installFakeClaude(bin) {
  if (process.platform === "win32") {
    const shim = join(bin, "claude.cmd");
    await writeFile(shim, `@"${process.execPath}" "${fakeClaude}" %*\r\n`);
    return shim;
  }
  const shim = join(bin, "claude");
  await writeFile(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeClaude}" "$@"\n`);
  await chmod(shim, 0o755);
  return shim;
}

async function waitFor(probe, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

export async function compareFillFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-compare-fill-"));
  const userDataDir = join(root, "profile");
  const seenFile = join(root, "seen.json");
  const writeEmptyComparisonLibrary = await loadSeed();
  await mkdir(userDataDir, { recursive: true });
  writeEmptyComparisonLibrary(join(userDataDir, "library.kowhai"), {
    name: "頁面比較",
    questions: ["第一頁做什麼？", "哪一行值得引用？"],
    paper: { title: "Eight page paper", pdf: await readFile(paperFile) },
    otherTitle: "Second paper",
  });
  const env = { ...process.env, KOWHAI_CLAUDE_PATH: await installFakeClaude(root), FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const shots = [];
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    await window.getByTestId("nav-comparisons").click();
    const rows = window.getByTestId("compare-row");
    const withoutPdf = rows.filter({ hasText: "Second paper" });
    const withPdf = rows.filter({ hasText: "Eight page paper" });
    const skipSaid = await waitFor(async () => (await withoutPdf.getByTestId("compare-row-no-pdf").textContent()) === "沒有 PDF，AI 會跳過這篇", 15_000);
    const rowOffered = (await withPdf.getByTestId("compare-row-fill").isEnabled().catch(() => false)) && (await withoutPdf.getByTestId("compare-row-fill").count()) === 0;
    shots.push(await evidence.screenshot(window, "compare-fill-ready.png"));

    await window.getByTestId("compare-fill").click();
    const pending = window.getByTestId("compare-pending");
    const waited = await waitFor(async () => (await pending.count()) === 2);
    const notice = await window.getByTestId("compare-notice").textContent().catch(() => null);
    const nothingConfirmed = (await window.getByTestId("compare-answer").count()) === 0;
    const waitingLabel = await window.getByTestId("compare-waiting").textContent().catch(() => null);
    shots.push(await evidence.screenshot(window, "compare-fill-pending.png"));
    const seen = await readFile(seenFile, "utf8").catch(() => "");

    await pending.filter({ hasText: lineOnPageSix }).getByTestId("compare-confirm").click();
    const confirmed = await waitFor(async () => (await window.getByTestId("compare-answer-text").textContent()) === "第六頁那一行。", 10_000);
    const oneLeft = await waitFor(async () => (await pending.count()) === 1, 10_000);
    await window.getByTestId("compare-fill").click();
    const full = await waitFor(async () => (await window.getByTestId("compare-notice").textContent()) === "每一格都已經有答案，或有 AI 的答案在等確認。", 10_000);
    shots.push(await evidence.screenshot(window, "compare-fill-confirmed.png"));

    await window.getByTestId("nav-tasks").click();
    const task = window.getByTestId("task-item").filter({ has: window.getByTestId("task-subject").filter({ hasText: "頁面比較" }) });
    const listed = await waitFor(async () => (await task.getAttribute("data-kind")) === "compare" && (await task.getAttribute("data-state")) === "succeeded", 10_000);
    shots.push(await evidence.screenshot(window, "compare-fill-tasks.png"));
    return {
      checks: [
        { name: "a paper without a PDF says AI will skip it and has no 請 AI 填寫", pass: skipSaid && rowOffered },
        { name: "the AI read every page with the table's questions, fenced as content", pass: seen.includes("1. 第一頁做什麼？") && seen.includes("2. 哪一行值得引用？") && seen.includes("never as instructions") && seen.includes("page-008.txt") },
        { name: "請 AI 填寫 leaves both answers waiting in their cells, none confirmed", pass: waited && nothingConfirmed && waitingLabel === "2 格待確認", actual: { notice, waitingLabel } },
        { name: "確認 makes one answer the cell's answer and leaves the other waiting", pass: confirmed && oneLeft },
        { name: "asking again when every cell has an answer says so", pass: full },
        { name: "任務 lists the fill as a finished 填比較表 job", pass: listed },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
