import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
const recordings = join(appDir, "e2e/fixtures/find-papers-lookup.json");
const source = { title: "Sensor validation for reactor monitoring", doi: "10.5555/kowhai.synthetic.3", abstract: "We check reactor sensors against a running model." };

async function loadRelatedSeed() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const module = await server.ssrLoadModule(join(appDir, "e2e/seed-library.ts"));
    return module.writeRelatedLibrary;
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

export async function relatedPapersFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-related-"));
  const userDataDir = join(root, "profile");
  const seenFile = join(root, "seen.json");
  const shots = [];
  let app;
  try {
    await mkdir(userDataDir, { recursive: true });
    const writeRelatedLibrary = await loadRelatedSeed();
    writeRelatedLibrary(join(userDataDir, "library.kowhai"), source);
    const shim = await installFakeClaude(root);
    const env = {
      ...process.env,
      KOWHAI_CLAUDE_PATH: shim,
      KOWHAI_LOOKUP_RECORDINGS: recordings,
      FAKE_CLAUDE_MODE: "replay",
      FAKE_CLAUDE_REPLAY: stream,
      FAKE_CLAUDE_SEEN_FILE: seenFile,
    };
    delete env["KOWHAI_SAMPLE_LIBRARY"];
    delete env["KOWHAI_SYNC_FOLDER"];
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
    await showAllPapers(window);
    await window.getByTestId("library-row").filter({ hasText: source.title }).click();
    const button = window.getByTestId("paper-find-related");
    const label = await button.textContent();
    const readyBefore = await button.isEnabled();
    shots.push(await evidence.screenshot(window, "related-papers-ready.png"));
    await button.click();
    const report = window.getByTestId("paper-related-report");
    await report.waitFor({ state: "visible", timeout: 30_000 });
    const reportText = await report.textContent();
    const known = await window.getByTestId("paper-related-in-library").allTextContents();
    const readyAfter = await window.getByTestId("paper-find-related").isEnabled();
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `related-papers-report-${theme}.png`));
    }
    await window.evaluate(() => {
      delete globalThis.document.documentElement.dataset["theme"];
    });
    const seen = await readFile(seenFile, "utf8");
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-found").click();
    await window.getByTestId("find-candidate").first().waitFor({ state: "visible", timeout: 15_000 });
    const cards = await window.getByTestId("find-candidate").count();
    const sources = await window.getByTestId("find-candidate-source").allTextContents();
    shots.push(await evidence.screenshot(window, "related-papers-tasks.png"));
    await window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
    const subject = await window.locator('[data-testid="task-item"][data-kind="find-papers"]').getByTestId("task-subject").first().textContent();
    shots.push(await evidence.screenshot(window, "related-papers-task.png"));
    return {
      checks: [
        { name: "the paper's details offer 找相關論文", pass: label === "找相關論文" && readyBefore, actual: { label, readyBefore } },
        { name: "the report says 2 wait in 任務 and 1 is already in the library", pass: reportText === "AI 找到 7 篇相關論文：2 篇新的等你在「任務」確認，1 篇已在書庫。", actual: reportText },
        { name: "the paper already in the library is marked 已在書庫", pass: known.length === 1 && known[0]?.includes(source.title) === true, actual: known },
        { name: "the button is ready again after the search", pass: readyAfter },
        { name: "the agent was given the title, authors and abstract", pass: seen.includes(`Title: ${source.title}`) && seen.includes("Erik Lindqvist") && seen.includes(source.abstract) },
        { name: "two found papers wait in 任務, each naming the source paper", pass: cards === 2 && sources.length === 2 && sources.every((line) => line === `與「${source.title}」相關`), actual: { cards, sources } },
        { name: "the job shows in 任務 as 相關論文：<title>", pass: subject === `相關論文：${source.title}`, actual: subject },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
