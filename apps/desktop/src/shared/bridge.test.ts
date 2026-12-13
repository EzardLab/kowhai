import { describe, expect, it } from "vitest";
import { isAgentSelfTestResult } from "./bridge";

describe("isAgentSelfTestResult", () => {
  it("accepts both result shapes", () => {
    expect(isAgentSelfTestResult({ ok: true, reply: "OK", claudePath: "/bin/claude" })).toBe(true);
    expect(isAgentSelfTestResult({ ok: false, reason: "timeout", message: "No answer" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isAgentSelfTestResult(null)).toBe(false);
    expect(isAgentSelfTestResult({ ok: true, reply: "OK" })).toBe(false);
    expect(isAgentSelfTestResult({ ok: false, reason: "x" })).toBe(false);
    expect(isAgentSelfTestResult({ ok: "yes", reply: "OK", claudePath: "/" })).toBe(false);
  });
});
