import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
const recordings = join(appDir, "e2e/fixtures/find-papers-lookup.json");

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

async function launch(userDataDir, env) {
  const app = await electron.launch({
    args: [appDir, `--user-data-dir=${userDataDir}`],
    cwd: appDir,
    env: { ...process.env, KOWHAI_LOOKUP_RECORDINGS: recordings, ...env },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

async function findPapers(window, topic) {
  await window.getByTestId("nav-find-papers").click();
  await window.getByTestId("find-topic").fill(topic);
  await window.getByTestId("find-start").click();
  await window.getByTestId("nav-tasks").click();
  await window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
}

function reaches(window, state) {
  return window
    .locator(`[data-testid="task-item"][data-state="${state}"]`)
    .first()
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true, () => false);
}

export async function tasksFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-tasks-"));
  const profile = join(root, "profile");
  const shim = await installFakeClaude(root);
  const shots = [];
  let app;
  try {
    const first = await launch(profile, { KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: join(root, "fake.pid") });
    app = first.app;
    await findPapers(first.window, "loop twins");
    const running = await reaches(first.window, "running");
    const tip = await first.window.getByTestId("nav-tasks").getAttribute("aria-description");
    shots.push(await evidence.screenshot(first.window, "tasks-running.png"));
    await first.window.getByTestId("task-stop").click();
    const stopped = await reaches(first.window, "cancelled");
    await app.close();
    app = undefined;

    const second = await launch(profile, { KOWHAI_CLAUDE_PATH: join(root, "missing", "claude") });
    app = second.app;
    await findPapers(second.window, "reactor monitoring");
    const failed = await reaches(second.window, "failed");
    const why = await second.window.getByTestId("task-result").first().textContent();
    await app.close();
    app = undefined;

    const third = await launch(profile, { KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream });
    app = third.app;
    const { window } = third;
    await findPapers(window, "digital twins of heated test loops");
    const succeeded = await reaches(window, "succeeded");
    const result = await window.getByTestId("task-result").first().textContent();
    const states = await window.getByTestId("task-item").evaluateAll((items) => items.map((item) => item.getAttribute("data-state")));
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `tasks-all-${theme}.png`));
    }
    await window.locator('[data-testid="tasks-filter"][data-filter="failed"]').click();
    const filtered = await window.getByTestId("task-item").count();
    await window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
    await window.getByTestId("task-review").click();
    const opened = await window.getByTestId("found-count").filter({ hasText: "3 篇等你確認" }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const badge = await window.getByTestId("nav-count-tasks").textContent();
    shots.push(await evidence.screenshot(window, "tasks-found.png"));
    return {
      checks: [
        { name: "a running task shows as running, and in the rail icon's tip", pass: running && tip === "1 個進行中", actual: tip },
        { name: "停止 stops it", pass: stopped },
        { name: "a failed task says why", pass: failed && why === "找不到 Claude Code。請先安裝並登入 Claude Code。", actual: why },
        { name: "a finished task says what came out", pass: succeeded && result === "AI 提出 3 篇論文，3 個等你確認。", actual: result },
        { name: "every status is kept after a restart, newest first", pass: states.join("|") === "succeeded|failed|cancelled", actual: states },
        { name: "失敗 on the left shows only failed tasks", pass: filtered === 1, actual: filtered },
        { name: "去確認 opens the found papers", pass: opened },
        { name: "the rail icon counts what waits", pass: badge === "3", actual: badge },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
