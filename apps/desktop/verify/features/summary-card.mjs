import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/summary/eight-page/stream.jsonl");
const pdf = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const written = "The paper opens with a short first page. Its middle pages only keep the reader busy. The sixth page holds the one line worth quoting.";
const edited = "A short test paper whose sixth page holds the one line worth quoting.";

async function waitFor(probe, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe()) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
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

export async function summaryCardFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-summary-"));
  const seenFile = join(root, "seen.json");
  const shim = await installFakeClaude(root);
  const env = { ...process.env, KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile };
  const shots = [];
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${join(root, "profile")}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(pdf);
    const inReader = window.getByTestId("reader-summary");
    const offered = await waitFor(async () => (await inReader.getAttribute("data-state").catch(() => null)) === "none");
    shots.push(await evidence.screenshot(window, "summary-card-reader-ready.png"));
    await inReader.getByTestId("summary-write").click();
    const pending = await waitFor(async () => (await inReader.getAttribute("data-state").catch(() => null)) === "pending");
    const report = await inReader.getByTestId("summary-report").textContent().catch(() => null);
    const text = await inReader.getByTestId("summary-text").textContent().catch(() => null);
    const badge = (await inReader.textContent())?.includes("待確認") === true;
    shots.push(await evidence.screenshot(window, "summary-card-reader-pending.png"));
    const seen = await readFile(seenFile, "utf8").catch(() => "");

    const counted = await waitFor(async () => (await window.getByTestId("nav-count-tasks").textContent().catch(() => null)) === "1", 10_000);
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-summaries").click();
    const waiting = window.getByTestId("waiting-summary");
    const listed = await waitFor(async () => (await waiting.count()) === 1, 10_000);
    shots.push(await evidence.screenshot(window, "summary-card-tasks.png"));
    await waiting.getByTestId("summary-edit").click();
    await waiting.getByTestId("summary-edit-text").fill(edited);
    await waiting.getByTestId("summary-edit-save").click();
    const cleared = await waitFor(() => window.getByTestId("waiting-summaries-empty").isVisible(), 10_000);
    const badgeGone = await waitFor(async () => (await window.getByTestId("nav-count-tasks").count()) === 0, 10_000);

    await showAllPapers(window);
    await window.getByTestId("library-row").first().click();
    const inLibrary = window.getByTestId("paper-summary");
    const confirmed = await waitFor(async () => (await inLibrary.getAttribute("data-state").catch(() => null)) === "confirmed", 10_000);
    const shown = await inLibrary.getByTestId("summary-text").textContent().catch(() => null);
    const plain = (await inLibrary.getByTestId("summary-confirm").count()) === 0;
    shots.push(await evidence.screenshot(window, "summary-card-library-confirmed.png"));
    return {
      checks: [
        { name: "請 AI 寫摘要 is offered in the reader's panel for a PDF with no summary", pass: offered },
        { name: "the AI was given all eight pages and the summary prompt", pass: seen.includes("page-008.txt") && seen.includes("Summarize the paper in three sentences") },
        { name: "the three sentences wait, marked 待確認", pass: pending && badge && text === written && report === "AI 寫好摘要了，等你確認。", actual: { report, text } },
        { name: "the waiting summary counts in the 任務 badge", pass: counted },
        { name: "任務 lists it under 等你確認, and 編輯 then 改好並確認 clears it", pass: listed && cleared && badgeGone },
        { name: "the library shows the confirmed, edited summary plainly", pass: confirmed && shown === edited && plain, actual: shown },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
