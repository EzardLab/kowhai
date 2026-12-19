import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { isAgentSelfTestResult, type AgentSelfTestResult, type KowhaiBridge } from "../src/shared/bridge";

declare global {
  var kowhai: KowhaiBridge;
}

const fixture = resolve("../../packages/agent-runner/test/fake-claude.mjs");

function installFakeClaude(): string {
  const bin = mkdtempSync(join(tmpdir(), "kowhai-e2e-bin-"));
  if (process.platform === "win32") {
    const shim = join(bin, "claude.cmd");
    writeFileSync(shim, `@"${process.execPath}" "${fixture}" %*\r\n`);
    return shim;
  }
  const shim = join(bin, "claude");
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fixture}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

async function selfTest(env: Record<string, string>): Promise<AgentSelfTestResult> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-self-test-"))}`], env: { ...baseEnv(), ...env } });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("app-root")).toBeVisible();
    const result: unknown = await window.evaluate(() => globalThis.kowhai.agent.selfTest());
    if (!isAgentSelfTestResult(result)) {
      throw new Error(`Unexpected result: ${JSON.stringify(result)}`);
    }
    return result;
  } finally {
    await app.close();
  }
}

test("main starts claude -p with the fixed test prompt", async () => {
  const shim = installFakeClaude();
  const result = await selfTest({ KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "success" });
  expect(result).toMatchObject({ ok: true, claudePath: shim });
  expect(result.ok && result.reply).toContain("Reply with exactly: OK");
  expect(result.ok && result.reply).toContain("--max-turns");
});

test("main reports Claude's own error", async () => {
  const result = await selfTest({ KOWHAI_CLAUDE_PATH: installFakeClaude(), FAKE_CLAUDE_MODE: "not-logged-in" });
  expect(result).toEqual({ ok: false, reason: "claude-error", message: "Not logged in · Please run /login" });
});

test("main reports a missing claude", async () => {
  const missing = join(mkdtempSync(join(tmpdir(), "kowhai-e2e-none-")), "claude");
  const result = await selfTest({ KOWHAI_CLAUDE_PATH: missing });
  expect(result).toMatchObject({ ok: false, reason: "not-installed" });
});
