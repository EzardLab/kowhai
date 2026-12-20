import { describe, expect, it } from "vitest";
import { isSummaryReport, isWaitingSummaries, parseSummaryConfirm, parseSummaryReject } from "./summaries";

describe("summary bridge shapes", () => {
  it("accepts a finished or failed report and refuses anything else", () => {
    expect(isSummaryReport({ ok: true, paperId: "p", dropped: 1 })).toBe(true);
    expect(isSummaryReport({ ok: false, paperId: "p", reason: "busy", message: "m" })).toBe(true);
    expect(isSummaryReport({ ok: true, paperId: "p", dropped: -1 })).toBe(false);
    expect(isSummaryReport({ ok: true, paperId: "", dropped: 0 })).toBe(false);
    expect(isSummaryReport({ ok: false, paperId: "p" })).toBe(false);
    expect(isSummaryReport(null)).toBe(false);
  });

  it("accepts a list of waiting summaries", () => {
    expect(isWaitingSummaries([{ id: "s", paperId: "p", title: "T", text: "A. B. C." }])).toBe(true);
    expect(isWaitingSummaries([{ id: "s", paperId: "p", title: "T" }])).toBe(false);
    expect(isWaitingSummaries({})).toBe(false);
  });

  it("reads confirm and reject input", () => {
    expect(parseSummaryConfirm({ summaryId: "s" })).toEqual({ summaryId: "s" });
    expect(parseSummaryConfirm({ summaryId: "s", text: "edited", extra: 1 })).toEqual({ summaryId: "s", text: "edited" });
    expect(parseSummaryConfirm({ summaryId: "s", text: 3 })).toBeUndefined();
    expect(parseSummaryConfirm({ summaryId: "" })).toBeUndefined();
    expect(parseSummaryReject({ summaryId: "s", reason: "不準確" })).toEqual({ summaryId: "s", reason: "不準確" });
    expect(parseSummaryReject({ summaryId: "s" })).toBeUndefined();
  });
});
