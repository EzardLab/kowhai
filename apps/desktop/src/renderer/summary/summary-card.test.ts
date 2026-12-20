import { describe, expect, it } from "vitest";
import { summaryCard, summaryReportLine, type CardSummary } from "./summary-card";

const base = { paperId: "p" };
const pending = (id: string, proposedAt: string): CardSummary => ({ ...base, id, text: `pending ${id}`, proposedAt, state: "pending" });
const confirmed = (id: string, verifiedAt: string, originalText?: string): CardSummary => ({
  ...base,
  id,
  text: `confirmed ${id}`,
  proposedAt: "2026-12-20T00:00:00.000Z",
  state: "verified",
  verifiedAt,
  ...(originalText === undefined ? {} : { originalText }),
});
const rejected: CardSummary = { ...base, id: "r", text: "rejected", proposedAt: "2026-12-20T00:00:09.000Z", state: "rejected" };

describe("summaryCard", () => {
  it("offers to write a summary when the paper has none, and says why it cannot", () => {
    expect(summaryCard({ summaries: [], paperId: "p", hasPdf: true, status: null })).toEqual({ kind: "none", why: null });
    expect(summaryCard({ summaries: [rejected], paperId: "p", hasPdf: true, status: null })).toEqual({ kind: "none", why: null });
    expect(summaryCard({ summaries: [], paperId: "p", hasPdf: false, status: null })).toEqual({ kind: "none", why: "需要 PDF 才能寫摘要。" });
  });

  it("shows this paper's own job running or queued, and stays ready while other jobs run", () => {
    expect(summaryCard({ summaries: [confirmed("c", "2026-12-20T00:00:01.000Z")], paperId: "p", hasPdf: true, status: { kind: "running", id: "j" } })).toEqual({ kind: "running", id: "j" });
    expect(summaryCard({ summaries: [], paperId: "p", hasPdf: true, status: { kind: "queued", id: "q", place: 2 } })).toEqual({ kind: "queued", id: "q", place: 2 });
  });

  it("shows the newest waiting summary before any confirmed one", () => {
    const summaries = [confirmed("c", "2026-12-20T00:00:05.000Z"), pending("old", "2026-12-20T00:00:01.000Z"), pending("new", "2026-12-20T00:00:02.000Z")];
    expect(summaryCard({ summaries, paperId: "p", hasPdf: true, status: null })).toEqual({ kind: "pending", id: "new", text: "pending new" });
  });

  it("shows the summary confirmed last, and whether a person changed it", () => {
    const summaries = [confirmed("late", "2026-12-20T00:00:05.000Z", "agent text"), confirmed("early", "2026-12-20T00:00:03.000Z"), rejected];
    expect(summaryCard({ summaries, paperId: "p", hasPdf: true, status: null })).toEqual({ kind: "confirmed", text: "confirmed late", edited: true });
    expect(summaryCard({ summaries: [confirmed("only", "2026-12-20T00:00:03.000Z")], paperId: "p", hasPdf: true, status: null })).toEqual({ kind: "confirmed", text: "confirmed only", edited: false });
  });
});

describe("summaryReportLine", () => {
  it("says the summary waits, and how many sentences were left out", () => {
    expect(summaryReportLine({ ok: true, paperId: "p", dropped: 0 })).toBe("AI 寫好摘要了，等你確認。");
    expect(summaryReportLine({ ok: true, paperId: "p", dropped: 1 })).toBe("AI 寫好摘要了，等你確認。有 1 句在原文找不到出處，已拿掉。");
    expect(summaryReportLine({ ok: false, paperId: "p", reason: "cancelled", message: "已停止寫摘要。" })).toBe("已停止寫摘要。");
  });
});
