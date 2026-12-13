import { describe, expect, it } from "vitest";
import { isAgentSelfTestResult, isSyncStatus } from "./bridge";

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

describe("isSyncStatus", () => {
  it("accepts a status", () => {
    expect(isSyncStatus({ mode: "folder", state: "ok", message: "Synced.", deviceId: "a" })).toBe(true);
    expect(isSyncStatus({ mode: "off", state: "never", message: "", deviceId: "a" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isSyncStatus(null)).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "", deviceId: "a" })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "done", message: "", deviceId: "a" })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "ok", deviceId: "a" })).toBe(false);
  });
});
