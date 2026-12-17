import type { FindPapersReport, FoundOutcome, FoundRow, PaperCandidateView } from "../../shared/find-papers";

export function identifierLine(item: { readonly doi?: string; readonly arxivId?: string }): string {
  const parts = [...(item.doi === undefined ? [] : [`DOI ${item.doi}`]), ...(item.arxivId === undefined ? [] : [`arXiv:${item.arxivId}`])];
  return parts.join(" · ");
}

export function citationLine(candidate: PaperCandidateView): string {
  return [candidate.authors, candidate.venue, candidate.year].filter((part): part is string => part !== undefined && part !== "").join(" · ");
}

const outcomeLabels: Readonly<Record<FoundOutcome, string>> = {
  proposed: "等你確認",
  "in-library": "已在書庫",
  "already-pending": "之前找過，還在等你確認",
  duplicate: "重複列出",
  "not-resolved": "查不到資料，沒有存",
};

export function outcomeLabel(outcome: FoundOutcome): string {
  return outcomeLabels[outcome];
}

export interface CandidateGroups {
  readonly pending: readonly PaperCandidateView[];
  readonly done: readonly PaperCandidateView[];
}

export function groupCandidates(candidates: readonly PaperCandidateView[]): CandidateGroups {
  return {
    pending: candidates.filter((candidate) => candidate.state === "pending"),
    done: candidates.filter((candidate) => candidate.state !== "pending"),
  };
}

export function stateLabel(candidate: PaperCandidateView): string {
  if (candidate.state === "verified") {
    return "已加入書庫";
  }
  return candidate.state === "rejected" ? "已退回" : "待確認";
}

export function reportHeadline(report: FindPapersReport): string {
  if (!report.ok) {
    return report.message;
  }
  const proposed = report.found.filter((row) => row.outcome === "proposed").length;
  if (report.found.length === 0) {
    return "AI 沒有找到符合的論文。";
  }
  return proposed === 0 ? `AI 找到 ${String(report.found.length)} 篇，沒有新的論文要確認。` : `AI 找到 ${String(report.found.length)} 篇，${String(proposed)} 篇新的等你確認。`;
}

export function skippedRows(report: FindPapersReport): readonly FoundRow[] {
  return report.ok ? report.found.filter((row) => row.outcome !== "proposed") : [];
}
