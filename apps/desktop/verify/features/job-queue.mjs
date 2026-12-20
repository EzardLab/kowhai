import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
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

function row(window, topic) {
  return window.getByTestId("find-running").filter({ hasText: topic });
}

function task(window, topic) {
  return window.getByTestId("task-item").filter({ has: window.getByTestId("task-subject").getByText(topic, { exact: true }) });
}

async function search(window, topic) {
  await window.getByTestId("find-topic").fill(topic);
  await window.getByTestId("find-start").click();
  return row(window, topic)
    .waitFor({ state: "visible", timeout: 15_000 })
    .then(() => true, () => false);
}

function reaches(locator, state) {
  return locator
    .and(locator.page().locator(`[data-state="${state}"]`))
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true, () => false);
}

export async function jobQueueFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-job-queue-"));
  const shim = await installFakeClaude(root);
  const shots = [];
  let app;
  try {
    app = await electron.launch({
      args: [appDir, `--user-data-dir=${join(root, "profile")}`],
      cwd: appDir,
      env: { ...process.env, KOWHAI_LOOKUP_RECORDINGS: recordings, KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: join(root, "fake.pid") },
    });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-find-papers").click();
    const first = await search(window, "loop twins");
    const second = await search(window, "reactor sensors");
    const bothRun = (await reaches(row(window, "loop twins"), "running")) && (await reaches(row(window, "reactor sensors"), "running"));
    await search(window, "heat exchangers");
    await search(window, "natural circulation");
    const queued = await reaches(row(window, "natural circulation"), "queued");
    const queuedText = await row(window, "natural circulation").textContent();
    shots.push(await evidence.screenshot(window, "job-queue-find.png"));

    await window.getByTestId("nav-tasks").click();
    const runningTasks = window.locator('[data-testid="task-item"][data-state="running"]');
    await runningTasks.nth(2).waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined);
    const running = await runningTasks.count();
    const waitingResult = await task(window, "natural circulation").getByTestId("task-result").textContent();
    const tip = await window.getByTestId("nav-tasks").getAttribute("aria-description");
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `job-queue-tasks-${theme}.png`));
    }
    await task(window, "reactor sensors").getByTestId("task-stop").click();
    const stopped = await reaches(task(window, "reactor sensors"), "cancelled");
    const movedUp = await reaches(task(window, "natural circulation"), "running");
    const otherStillRuns = await reaches(task(window, "loop twins"), "running");
    shots.push(await evidence.screenshot(window, "job-queue-moved-up.png"));
    await window.getByTestId("tasks-stop-all").click();
    const question = await window.getByTestId("tasks-stop-all-ask").textContent();
    shots.push(await evidence.screenshot(window, "job-queue-stop-all-ask.png"));
    await window.getByTestId("tasks-stop-all-confirm").click();
    const allStopped = await window
      .locator('[data-testid="task-item"][data-state="running"]')
      .first()
      .waitFor({ state: "detached", timeout: 20_000 })
      .then(() => true, () => false);
    return {
      checks: [
        { name: "two searches started back to back both start", pass: first && second && bothRun },
        { name: "a fourth search waits in line with its place instead of being refused", pass: queued && (queuedText ?? "").includes("排隊中，第 1 位"), actual: queuedText },
        { name: "任務 shows three running and the queued one with its place", pass: running === 3 && waitingResult === "排隊中，第 1 位。前面的 AI 工作結束後就會開始。", actual: { running, waitingResult } },
        { name: "the rail icon's tip counts running and queued jobs", pass: tip === "3 個進行中，1 個排隊中", actual: tip },
        { name: "停止 on one job stops only that job", pass: stopped && otherStillRuns },
        { name: "the queued search starts when a slot frees", pass: movedUp },
        { name: "全部停止 asks first, then stops every running job", pass: (question ?? "").includes("要停止全部 3 個 AI 工作嗎") && allStopped, actual: question },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
