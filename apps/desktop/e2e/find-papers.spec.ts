import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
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

function baseEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

async function launch(userDataDir: string, env: Record<string, string>): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_CLAUDE_PATH: installFakeClaude(), KOWHAI_LOOKUP_RECORDINGS: recordings, ...env },
  });
  const window = await app.firstWindow();
  await window.getByTestId("nav-find-papers").click();
  await expect(window.getByTestId("find-screen")).toBeVisible();
  return { app, window };
}

function card(window: Page, title: string) {
  return window.getByTestId("find-candidate").filter({ hasText: title });
}

test("finds papers on a topic, then adds one to the library and rejects another", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-find-"));
  const seen = join(userDataDir, "seen.json");
  const first = await launch(userDataDir, { FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seen });
  const { window } = first;
  await expect(window.getByTestId("find-count")).toHaveText("0 篇等你確認");
  await expect(window.getByTestId("find-start")).toBeDisabled();
  await window.getByTestId("find-topic").fill("digital twins of heated test loops");
  await window.getByTestId("find-start").click();
  await expect(window.getByTestId("find-report-line")).toHaveText("AI 找到 7 篇，3 篇新的等你確認。");
  await expect(window.getByTestId("find-count")).toHaveText("3 篇等你確認");
  await expect(window.getByTestId("find-skipped").locator("li")).toHaveCount(4);

  const asked = readFileSync(seen, "utf8");
  expect(asked).toContain("digital twins of heated test loops");
  expect(asked).toContain("WebSearch");

  const twin = card(window, "A reduced-order digital twin of a heated test loop");
  await expect(twin).toContainText("Rivera、Okafor · Journal of Synthetic Test Data · 2025");
  await expect(twin.getByTestId("find-candidate-reason")).toContainText("Builds and validates a loop twin");
  await window.screenshot({ path: test.info().outputPath("find-papers-found.png") });

  await twin.getByTestId("find-confirm").click();
  await expect(window.getByTestId("find-count")).toHaveText("2 篇等你確認");
  const surrogates = card(window, "Physics-informed surrogates for natural circulation loops");
  await surrogates.getByTestId("find-reject").click();
  await expect(surrogates.getByTestId("find-reject-save")).toBeDisabled();
  await surrogates.getByTestId("find-reject-reason").fill("跟主題無關");
  await surrogates.getByTestId("find-reject-save").click();
  await expect(window.getByTestId("find-count")).toHaveText("1 篇等你確認");
  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-rows")).toContainText("A reduced-order digital twin of a heated test loop");
  await first.app.close();

  const again = await launch(userDataDir, {});
  await expect(again.window.getByTestId("find-count")).toHaveText("1 篇等你確認");
  await again.window.getByTestId("find-done").locator("summary").click();
  await expect(again.window.locator('[data-testid="find-candidate"][data-state="verified"]')).toHaveCount(1);
  await expect(again.window.getByTestId("find-reject-reason-shown")).toHaveText("退回原因：跟主題無關");
  const rejected = again.window.locator('[data-testid="find-candidate"][data-state="rejected"]');
  await expect(rejected.getByTestId("find-candidate-reason")).toContainText("Trains a surrogate that runs fast enough for online use.");
  await again.window.screenshot({ path: test.info().outputPath("find-papers-rejected.png") });
  await again.app.close();
});

test("stops a search that is still running", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-find-stop-"));
  const { app, window } = await launch(userDataDir, { FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_PID_FILE: join(userDataDir, "fake.pid") });
  await window.getByTestId("find-topic").fill("loop twins");
  await window.getByTestId("find-start").click();
  await expect(window.getByTestId("find-running")).toBeVisible();
  await window.getByTestId("find-cancel").click();
  await expect(window.getByTestId("find-report-line")).toHaveText("已停止找論文。", { timeout: stopWaitMs });
  await expect(window.getByTestId("find-start")).toBeEnabled();
  await app.close();
});

test("says so when Claude Code is missing", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-find-none-"));
  const missing = join(mkdtempSync(join(tmpdir(), "kowhai-e2e-none-")), "claude");
  const { app, window } = await launch(userDataDir, { KOWHAI_CLAUDE_PATH: missing });
  await window.getByTestId("find-topic").fill("loop twins");
  await window.getByTestId("find-start").click();
  await expect(window.getByTestId("find-report-line")).toHaveText("找不到 Claude Code。請先安裝並登入 Claude Code。");
  await app.close();
});
