import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { fakeAgentEnv } from "./fixtures/fake-agent-shims.mjs";
import { wideWindow } from "./wide-window";

const runner = resolve("../../packages/agent-runner/test");
const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

function installFakeClaude(bin: string): string {
  const script = join(runner, "fake-claude.mjs");
  const windows = process.platform === "win32";
  const shim = join(bin, windows ? "job-claude.cmd" : "job-claude");
  writeFileSync(shim, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

async function launch(env: Record<string, string>): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const bin = mkdtempSync(join(tmpdir(), "kowhai-agent-jobs-bin-"));
  const app = await electron.launch({
    args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-agent-jobs-"))}`],
    env: {
      ...inherited,
      ...fakeAgentEnv(bin, resolve("e2e/fixtures/fake-agent-cli.mjs")),
      KOWHAI_CLAUDE_PATH: installFakeClaude(bin),
      KOWHAI_LOOKUP_RECORDINGS: fixture("find-papers-lookup.json"),
      ...env,
    },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function talk(window: Page) {
  return window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-rows');
}

async function say(window: Page, text: string): Promise<void> {
  await window.locator('[data-testid="agent-terminal"]:not([hidden]) textarea').focus();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function openTalk(window: Page): Promise<void> {
  await window.getByTestId("agent-panel-toggle").click();
  await window.getByTestId("agent-new-codex").click();
  await expect(talk(window)).toContainText("codex ready");
}

test("a conversation starts a search that shows in 任務 and waits for the person", async () => {
  const { app, window } = await launch({ FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: join(runner, "fixtures/find-papers/synthetic-loop-twin.jsonl") });
  await window.getByTestId("nav-tasks").click();
  await openTalk(window);
  await say(window, "run kowhai-library find-papers loop twins");
  const item = window.getByTestId("task-item");
  await expect(item.getByTestId("task-subject")).toHaveText("loop twins", { timeout: 15_000 });
  await expect(talk(window)).toContainText("Started, not finished");
  await expect(item).toHaveAttribute("data-state", "succeeded", { timeout: 15_000 });
  await expect(item.getByTestId("task-subject")).toHaveText("loop twins");
  await expect(item.getByTestId("task-result")).toHaveText("AI 提出 3 篇論文，3 個等你確認。");
  await say(window, "run kowhai-library tasks");
  await expect(talk(window)).toContainText("finished · find-papers");
  await window.screenshot({ path: test.info().outputPath("agent-jobs.png") });
  await app.close();
});

test("a second job from a conversation runs beside the first, and the person stops each one", async () => {
  const pidFile = join(mkdtempSync(join(tmpdir(), "kowhai-agent-jobs-pid-")), "fake.pid");
  const { app, window } = await launch({ FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: pidFile });
  await window.getByTestId("nav-tasks").click();
  await openTalk(window);
  await say(window, "run kowhai-library find-papers loop twins");
  const first = window.getByTestId("task-item").filter({ hasText: "loop twins" });
  await expect(first).toHaveAttribute("data-state", "running");
  await say(window, "run kowhai-library find-papers another");
  const second = window.getByTestId("task-item").filter({ hasText: "another" });
  await expect(second).toHaveAttribute("data-state", "running");
  await expect(talk(window)).not.toContainText("Not started.");
  await second.getByTestId("task-stop").click();
  await expect(second).toHaveAttribute("data-state", "cancelled", { timeout: 15_000 });
  await expect(first).toHaveAttribute("data-state", "running");
  await first.getByTestId("task-stop").click();
  await expect(first).toHaveAttribute("data-state", "cancelled", { timeout: 15_000 });
  await app.close();
});

test("a conversation asks for a paper's claims", async () => {
  const { app, window } = await launch({ FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: join(runner, "fixtures/claims/synthetic-loop-twin/stream.jsonl") });
  await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  const paperId = await window.evaluate(async () => (await globalThis.kowhai.library.listPapers()).papers[0]?.id ?? "");
  expect(paperId).not.toBe("");
  await window.getByTestId("nav-tasks").click();
  await openTalk(window);
  await say(window, `run kowhai-library extract-claims ${paperId}`);
  const item = window.getByTestId("task-item");
  await expect(item).toHaveAttribute("data-kind", "extract-claims");
  await expect(item).toHaveAttribute("data-state", "succeeded", { timeout: 30_000 });
  await expect(item.getByTestId("task-result")).toHaveText("AI 提出 7 則論點，7 個等你確認。");
  await app.close();
});
