import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { fakeAgentEnv } from "../../e2e/fixtures/fake-agent-shims.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runner = resolve(appDir, "../../packages/agent-runner/test");

async function installFakeClaude(bin) {
  const script = join(runner, "fake-claude.mjs");
  const windows = process.platform === "win32";
  const shim = join(bin, windows ? "job-claude.cmd" : "job-claude");
  await writeFile(shim, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  await chmod(shim, 0o755);
  return shim;
}

export async function agentJobsFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-agent-jobs-"));
  let app;
  try {
    app = await electron.launch({
      args: [appDir, `--user-data-dir=${join(root, "profile")}`],
      cwd: appDir,
      env: {
        ...process.env,
        ...fakeAgentEnv(root, join(appDir, "e2e/fixtures/fake-agent-cli.mjs")),
        KOWHAI_CLAUDE_PATH: await installFakeClaude(root),
        KOWHAI_LOOKUP_RECORDINGS: join(appDir, "e2e/fixtures/find-papers-lookup.json"),
        FAKE_CLAUDE_MODE: "replay",
        FAKE_CLAUDE_REPLAY: join(runner, "fixtures/find-papers/synthetic-loop-twin.jsonl"),
      },
    });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const screen = window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-rows');
    const sees = (text) => screen.filter({ hasText: text }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const say = async (text) => {
      await window.locator('[data-testid="agent-terminal"]:not([hidden]) textarea').focus();
      await window.keyboard.type(text);
      await window.keyboard.press("Enter");
    };
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("agent-panel-toggle").click();
    await window.getByTestId("agent-new-codex").click();
    await sees("codex ready");
    await say("run kowhai-library find-papers loop twins");
    const started = await sees("Started, not finished");
    const finished = await window
      .locator('[data-testid="task-item"][data-kind="find-papers"][data-state="succeeded"]')
      .waitFor({ timeout: 20_000 })
      .then(() => true, () => false);
    const result = await window.getByTestId("task-result").first().textContent();
    const papers = await window.evaluate(async () => (await globalThis.kowhai.library.listPapers()).papers.length);
    await say("run kowhai-library tasks");
    const listed = await sees("finished · find-papers");
    const shot = await evidence.screenshot(window, "agent-jobs.png");
    return {
      checks: [
        { name: "the command answers at once that the search has started", pass: started },
        { name: "the search shows in 任務 and finishes", pass: finished },
        { name: "what it found waits, and nothing joined the library", pass: result === "AI 提出 3 篇論文，3 個等你確認。" && papers === 0, actual: { result, papers } },
        { name: "the agent can read how the job ended", pass: listed },
      ],
      screenshots: [shot],
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
