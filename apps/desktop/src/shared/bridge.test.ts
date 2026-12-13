import { describe, expect, it } from "vitest";
import { isAgentSelfTestResult, isGoogleAccountStatus, isLibraryChange, isSyncStatus } from "./bridge";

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
    expect(isSyncStatus({ mode: "cloud", state: "ok", message: "", deviceId: "a" })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "done", message: "", deviceId: "a" })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "ok", deviceId: "a" })).toBe(false);
  });
});

describe("isGoogleAccountStatus", () => {
  it("accepts every state", () => {
    for (const state of ["unavailable", "signed-out", "signing-in", "signed-in"]) {
      expect(isGoogleAccountStatus({ state, message: "" })).toBe(true);
    }
  });

  it("rejects anything else", () => {
    expect(isGoogleAccountStatus({ state: "maybe", message: "" })).toBe(false);
    expect(isGoogleAccountStatus({ state: "signed-in" })).toBe(false);
    expect(isGoogleAccountStatus(undefined)).toBe(false);
  });
});

describe("isLibraryChange", () => {
  it("accepts a change from this computer or from sync", () => {
    expect(isLibraryChange({ origin: "local", parts: ["papers"] })).toBe(true);
    expect(isLibraryChange({ origin: "sync", parts: [] })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isLibraryChange(null)).toBe(false);
    expect(isLibraryChange({ origin: "drive", parts: [] })).toBe(false);
    expect(isLibraryChange({ origin: "local", parts: [1] })).toBe(false);
    expect(isLibraryChange({ origin: "local" })).toBe(false);
  });
});
