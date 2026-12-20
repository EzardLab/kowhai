import { describe, expect, it } from "vitest";
import { isReadingStatus, isReadingStatusOutcome, parseReadingStatusAction } from "./reading-status-api";

describe("parseReadingStatusAction", () => {
  it("keeps setting a status by hand and starting to read", () => {
    expect(parseReadingStatusAction({ kind: "set", paperId: "p1", status: "read" })).toEqual({ kind: "set", paperId: "p1", status: "read" });
    expect(parseReadingStatusAction({ kind: "set", paperId: "p1", status: "unread" })).toEqual({ kind: "set", paperId: "p1", status: "unread" });
    expect(parseReadingStatusAction({ kind: "start", paperId: "p1" })).toEqual({ kind: "start", paperId: "p1" });
  });

  it("refuses anything else", () => {
    expect(parseReadingStatusAction(null)).toBeUndefined();
    expect(parseReadingStatusAction({ kind: "set", paperId: "p1" })).toBeUndefined();
    expect(parseReadingStatusAction({ kind: "set", paperId: "p1", status: "skimmed" })).toBeUndefined();
    expect(parseReadingStatusAction({ kind: "start" })).toBeUndefined();
    expect(parseReadingStatusAction({ kind: "start", paperId: "p".repeat(201) })).toBeUndefined();
    expect(parseReadingStatusAction({ kind: "finish", paperId: "p1" })).toBeUndefined();
  });
});

describe("isReadingStatusOutcome", () => {
  it("accepts a status or a failure with a message", () => {
    expect(isReadingStatusOutcome({ ok: true, status: "reading" })).toBe(true);
    expect(isReadingStatusOutcome({ ok: false, message: "找不到這篇論文" })).toBe(true);
    expect(isReadingStatusOutcome({ ok: true, status: "done" })).toBe(false);
    expect(isReadingStatusOutcome({ ok: false })).toBe(false);
    expect(isReadingStatusOutcome("ok")).toBe(false);
  });
});

describe("isReadingStatus", () => {
  it("knows the three statuses", () => {
    expect(["unread", "reading", "read", "done", 1].map(isReadingStatus)).toEqual([true, true, true, false, false]);
  });
});
