import { describe, expect, it } from "vitest";
import { toSelfTestResult } from "./agent-self-test";

describe("toSelfTestResult", () => {
  it("keeps the reply and where claude was found", () => {
    expect(toSelfTestResult({ ok: true, text: "OK", structured: undefined, sessionId: "s", numTurns: 1, durationMs: 5, costUsd: 0, claudePath: "/bin/claude" }))
      .toEqual({ ok: true, reply: "OK", claudePath: "/bin/claude" });
  });

  it("names every place searched when claude is missing", () => {
    expect(toSelfTestResult({ ok: false, error: { kind: "not-installed", searched: ["/a/claude", "/b/claude"] } }))
      .toEqual({ ok: false, reason: "not-installed", message: "Claude Code was not found. Looked in: /a/claude, /b/claude" });
  });

  it("passes Claude's own error through, such as not being signed in", () => {
    expect(toSelfTestResult({ ok: false, error: { kind: "claude-error", message: "Not logged in", sessionId: "s", exitCode: 1 } }))
      .toEqual({ ok: false, reason: "claude-error", message: "Not logged in" });
  });

  it("keeps only the end of stderr from a crash", () => {
    const result = toSelfTestResult({ ok: false, error: { kind: "exited", exitCode: 3, signal: null, stderr: `${"x".repeat(1000)}boom` } });
    expect(result).toMatchObject({ ok: false, reason: "exited" });
    expect(!result.ok && result.message.length).toBeLessThan(540);
    expect(!result.ok && result.message).toMatch(/^claude exited with 3: x+boom$/);
  });
});
