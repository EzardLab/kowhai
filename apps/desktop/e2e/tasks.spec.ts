import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
const recordings = resolve("e2e/fixtures/find-papers-lookup.json");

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

async function launch(userDataDir: string, env: Record<string, string>): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...inherited, KOWHAI_CLAUDE_PATH: installFakeClaude(), KOWHAI_LOOKUP_RECORDINGS: recordings, ...env },
  });
  return { app, window: await app.firstWindow() };
}

async function findPapers(window: Page, topic: string): Promise<void> {
  await window.getByTestId("nav-find-papers").click();
  await window.getByTestId("find-topic").fill(topic);
  await window.getByTestId("find-start").click();
}

test("shows a running task, stops it, and keeps every status after a restart", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-tasks-"));
  const first = await launch(userDataDir, { FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: join(userDataDir, "fake.pid") });
  await first.window.getByTestId("nav-tasks").click();
  await expect(first.window.getByTestId("tasks-empty")).toContainText("還沒有任務");
  await expect(first.window.getByTestId("nav-count-tasks")).toHaveCount(0);
  await findPapers(first.window, "loop twins");
  await expect(first.window.getByTestId("nav-tasks")).toHaveAccessibleDescription("1 個進行中");
  await first.window.getByTestId("nav-tasks").click();
  const item = first.window.getByTestId("task-item");
  await expect(item).toHaveAttribute("data-state", "running");
  await expect(item.getByTestId("task-subject")).toHaveText("loop twins");
  await first.window.screenshot({ path: test.info().outputPath("tasks-running.png") });

  await first.window.getByTestId("nav-find-papers").click();
  await expect(first.window.getByTestId("find-running")).toBeVisible();
  await first.window.getByTestId("nav-tasks").click();
  await item.getByTestId("task-stop").click();
  await expect(item).toHaveAttribute("data-state", "cancelled", { timeout: 15_000 });
  await expect(first.window.getByTestId("nav-tasks")).toHaveAccessibleDescription("");
  await first.app.close();

  const second = await launch(userDataDir, { FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream });
  await findPapers(second.window, "digital twins of heated test loops");
  await second.window.getByTestId("nav-tasks").click();
  await second.window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
  const items = second.window.getByTestId("task-item");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveAttribute("data-state", "succeeded", { timeout: 15_000 });
  await expect(items.nth(0).getByTestId("task-result")).toHaveText("AI 提出 3 篇論文，3 個等你確認。");
  await expect(items.nth(1)).toHaveAttribute("data-state", "cancelled");
  await second.window.locator('[data-testid="tasks-filter"][data-filter="cancelled"]').click();
  await expect(items).toHaveCount(1);
  await expect(items.getByTestId("task-subject")).toHaveText("loop twins");
  await second.window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
  await items.nth(0).getByTestId("task-review").click();
  await expect(second.window.getByTestId("found-count")).toHaveText("3 篇等你確認");
  await expect(second.window.getByTestId("nav-count-tasks")).toHaveText("3");
  await second.window.getByTestId("find-confirm").first().click();
  await expect(second.window.getByTestId("found-count")).toHaveText("2 篇等你確認");
  await expect(second.window.getByTestId("nav-count-tasks")).toHaveText("2");
  await second.window.getByTestId("nav-library").click();
  await expect(second.window.getByTestId("library-row")).toHaveCount(1);
  await second.window.getByTestId("nav-tasks").click();
  await expect(second.window.getByTestId("found-count")).toHaveText("2 篇等你確認");
  await second.app.close();
});

test("says why a task failed", async () => {
  const missing = join(mkdtempSync(join(tmpdir(), "kowhai-e2e-none-")), "claude");
  const { app, window } = await launch(mkdtempSync(join(tmpdir(), "kowhai-tasks-fail-")), { KOWHAI_CLAUDE_PATH: missing });
  await findPapers(window, "loop twins");
  await window.getByTestId("nav-tasks").click();
  await expect(window.getByTestId("task-item")).toHaveAttribute("data-state", "failed");
  await expect(window.getByTestId("task-result")).toHaveText("找不到 Claude Code。請先安裝並登入 Claude Code。");
  await app.close();
});

test("going back to 找論文 after a search ended does not leave it stuck on running", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-tasks-back-"));
  const { app, window } = await launch(userDataDir, { FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: join(userDataDir, "fake.pid") });
  await findPapers(window, "loop twins");
  await window.getByTestId("nav-tasks").click();
  await expect(window.getByTestId("task-stop")).toBeVisible();
  await window.getByTestId("nav-find-papers").click();
  await expect(window.getByTestId("find-running")).toBeVisible();
  await window.getByTestId("find-cancel").click();
  await expect(window.getByTestId("find-running")).toHaveCount(0, { timeout: 15_000 });
  await app.close();
});
