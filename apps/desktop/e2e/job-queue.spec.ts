import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const recordings = resolve("e2e/fixtures/find-papers-lookup.json");
const stopWaitMs = 15_000;

function installFakeClaude(): string {
  const bin = mkdtempSync(join(tmpdir(), "kowhai-e2e-bin-"));
  if (process.platform === "win32") {
    const shim = join(bin, "claude.cmd");
    writeFileSync(shim, `@"${process.execPath}" "${fakeClaude}" %*\r\n`);
    return shim;
  }
  const shim = join(bin, "claude");
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeClaude}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: {
      ...inherited,
      KOWHAI_CLAUDE_PATH: installFakeClaude(),
      KOWHAI_LOOKUP_RECORDINGS: recordings,
      FAKE_CLAUDE_MODE: "hang",
      FAKE_CLAUDE_PID_FILE: join(userDataDir, "fake.pid"),
    },
  });
  return { app, window: await app.firstWindow() };
}

async function search(window: Page, topic: string): Promise<void> {
  await window.getByTestId("find-topic").fill(topic);
  await window.getByTestId("find-start").click();
  await expect(window.getByTestId("find-running").filter({ hasText: topic })).toBeVisible();
}

function task(window: Page, topic: string) {
  return window.getByTestId("task-item").filter({ has: window.getByTestId("task-subject").getByText(topic, { exact: true }) });
}

test("two searches started back to back both run, a fourth waits in line, and each stops on its own", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-job-queue-"));
  const { app, window } = await launch(userDataDir);
  try {
    await window.getByTestId("nav-find-papers").click();
    await search(window, "loop twins");
    await search(window, "reactor sensors");
    await expect(window.locator('[data-testid="find-running"][data-state="running"]')).toHaveCount(2);
    await expect(window.getByTestId("find-start")).toHaveText("已在找這個主題");
    await expect(window.getByTestId("find-start")).toBeDisabled();

    await search(window, "heat exchangers");
    await search(window, "natural circulation");
    const waiting = window.getByTestId("find-running").filter({ hasText: "natural circulation" });
    await expect(waiting).toHaveAttribute("data-state", "queued");
    await expect(waiting).toContainText("排隊中，第 1 位");
    await window.screenshot({ path: test.info().outputPath("job-queue-find.png") });

    await window.getByTestId("nav-tasks").click();
    await expect(window.locator('[data-testid="task-item"][data-state="running"]')).toHaveCount(3);
    await expect(task(window, "natural circulation")).toHaveAttribute("data-state", "queued");
    await expect(task(window, "natural circulation").getByTestId("task-result")).toHaveText("排隊中，第 1 位。前面的 AI 工作結束後就會開始。");
    await expect(window.getByTestId("nav-tasks")).toHaveAccessibleDescription("3 個進行中，1 個排隊中");
    await window.screenshot({ path: test.info().outputPath("job-queue-tasks.png") });

    await task(window, "reactor sensors").getByTestId("task-stop").click();
    await expect(task(window, "reactor sensors")).toHaveAttribute("data-state", "cancelled", { timeout: stopWaitMs });
    await expect(task(window, "natural circulation")).toHaveAttribute("data-state", "running", { timeout: stopWaitMs });
    await expect(task(window, "loop twins")).toHaveAttribute("data-state", "running");

    await window.getByTestId("nav-find-papers").click();
    await search(window, "steam generators");
    await expect(window.getByTestId("find-running").filter({ hasText: "steam generators" })).toHaveAttribute("data-state", "queued");
    await window.getByTestId("find-running").filter({ hasText: "steam generators" }).getByTestId("find-cancel").click();
    await expect(window.getByTestId("find-running").filter({ hasText: "steam generators" })).toHaveCount(0);
    await expect(window.locator('[data-testid="find-running"][data-state="running"]')).toHaveCount(3);

    await search(window, "steam generators");
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("tasks-stop-all").click();
    await expect(window.getByTestId("tasks-stop-all-ask")).toContainText("要停止全部 4 個 AI 工作嗎？");
    await window.getByTestId("tasks-stop-all-cancel").click();
    await expect(window.locator('[data-testid="task-item"][data-state="running"]')).toHaveCount(3);
    await window.getByTestId("tasks-stop-all").click();
    await window.getByTestId("tasks-stop-all-confirm").click();
    await expect(window.locator('[data-testid="task-item"][data-state="running"]')).toHaveCount(0, { timeout: stopWaitMs });
    await expect(window.locator('[data-testid="task-item"][data-state="queued"]')).toHaveCount(0);
    await expect(window.locator('[data-testid="task-item"][data-state="cancelled"]')).toHaveCount(4);
    await expect(window.getByTestId("tasks-stop-all")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
