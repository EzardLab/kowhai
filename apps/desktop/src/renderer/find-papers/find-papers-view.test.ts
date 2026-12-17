import { describe, expect, it } from "vitest";
import type { PaperCandidateView } from "../../shared/find-papers";
import { citationLine, groupCandidates, identifierLine, outcomeLabel, reportHeadline, skippedRows, stateLabel } from "./find-papers-view";

const pending: PaperCandidateView = { id: "c1", title: "Loop twins", authors: "Rivera、Okafor", year: "2025", venue: "J. Test", doi: "10.5555/x", reason: "Fits.", state: "pending" };
const rejected: PaperCandidateView = { id: "c2", title: "Other", authors: "", arxivId: "2405.99901", reason: "No", state: "rejected", rejectReason: "No" };

describe("find-papers view", () => {
  it("formats identifiers and the citation line", () => {
    expect(identifierLine(pending)).toBe("DOI 10.5555/x");
    expect(identifierLine({ doi: "10.48550/arxiv.2405.99901", arxivId: "2405.99901" })).toBe("DOI 10.48550/arxiv.2405.99901 · arXiv:2405.99901");
    expect(identifierLine({})).toBe("");
    expect(citationLine(pending)).toBe("Rivera、Okafor · J. Test · 2025");
    expect(citationLine(rejected)).toBe("");
  });

  it("splits pending from handled candidates and labels them", () => {
    expect(groupCandidates([pending, rejected])).toEqual({ pending: [pending], done: [rejected] });
    expect([pending, rejected, { ...pending, state: "verified" as const }].map(stateLabel)).toEqual(["待確認", "已退回", "已加入書庫"]);
  });

  it("sums up a search", () => {
    const report = {
      ok: true as const,
      summary: "",
      found: [
        { title: "A", outcome: "proposed" as const },
        { title: "B", outcome: "in-library" as const },
        { title: "C", outcome: "not-resolved" as const, message: "No record" },
      ],
    };
    expect(reportHeadline(report)).toBe("AI 找到 3 篇，1 篇新的等你確認。");
    expect(skippedRows(report).map((row) => outcomeLabel(row.outcome))).toEqual(["已在書庫", "查不到資料，沒有存"]);
    expect(reportHeadline({ ok: true, summary: "", found: [] })).toBe("AI 沒有找到符合的論文。");
    expect(reportHeadline({ ok: true, summary: "", found: [{ title: "B", outcome: "duplicate" }] })).toBe("AI 找到 1 篇，沒有新的論文要確認。");
    expect(reportHeadline({ ok: false, reason: "timeout", message: "超過" })).toBe("超過");
    expect(skippedRows({ ok: false, reason: "timeout", message: "超過" })).toEqual([]);
  });
});
