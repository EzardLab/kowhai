import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runClaude, type ClaudeRunResult } from "@kowhai/agent-runner";
import type { AgentSelfTestResult } from "../shared/bridge";

export const selfTestPrompt = "Reply with exactly: OK";
const selfTestTimeoutMs = 60_000;

export function toSelfTestResult(result: ClaudeRunResult): AgentSelfTestResult {
  if (result.ok) {
    return { ok: true, reply: result.text, claudePath: result.claudePath };
  }
  const error = result.error;
  switch (error.kind) {
    case "not-installed":
      return { ok: false, reason: error.kind, message: `Claude Code was not found. Looked in: ${error.searched.join(", ")}` };
    case "bad-cwd":
      return { ok: false, reason: error.kind, message: `Work folder missing: ${error.cwd}` };
    case "timeout":
      return { ok: false, reason: error.kind, message: `No answer within ${Math.round(error.timeoutMs / 1000)} s` };
    case "cancelled":
      return { ok: false, reason: error.kind, message: "Cancelled" };
    case "claude-error":
      return { ok: false, reason: error.kind, message: error.message };
    case "exited":
      return { ok: false, reason: error.kind, message: `claude exited with ${String(error.exitCode ?? error.signal)}: ${error.stderr.slice(-500)}` };
    case "bad-output":
      return { ok: false, reason: error.kind, message: error.message };
    case "spawn-failed":
      return { ok: false, reason: error.kind, message: error.message };
  }
}

export async function runSelfTest(env: Readonly<Record<string, string | undefined>>): Promise<AgentSelfTestResult> {
  const workDir = await mkdtemp(join(tmpdir(), "kowhai-agent-"));
  try {
    const override = env["KOWHAI_CLAUDE_PATH"];
    const result = await runClaude({
      prompt: selfTestPrompt,
      cwd: workDir,
      timeoutMs: selfTestTimeoutMs,
      maxTurns: 1,
      env,
      ...(override === undefined || override === "" ? {} : { claudePath: override }),
    });
    return toSelfTestResult(result);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
