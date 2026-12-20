import type { SummaryReport } from "../../shared/summaries";
import type { JobStatus } from "../tasks/job-status";

export type SummaryCard =
  | { readonly kind: "none"; readonly why: string | null }
  | { readonly kind: "running"; readonly id: string }
  | { readonly kind: "queued"; readonly id: string; readonly place: number }
  | { readonly kind: "pending"; readonly id: string; readonly text: string }
  | { readonly kind: "confirmed"; readonly text: string; readonly edited: boolean };

export interface CardSummary {
  readonly id: string;
  readonly paperId: string;
  readonly text: string;
  readonly proposedAt: string;
  readonly state: "pending" | "verified" | "rejected";
  readonly verifiedAt?: string | undefined;
  readonly originalText?: string | undefined;
}

export interface SummaryCardInput {
  readonly summaries: readonly CardSummary[];
  readonly paperId: string;
  readonly hasPdf: boolean;
  readonly status: JobStatus | null;
}

export const summaryRejectReasons: readonly string[] = ["和原文不符", "漏了重點", "太籠統"];

function newest<T>(items: readonly T[], at: (item: T) => string): T | undefined {
  return items.reduce<T | undefined>((best, item) => (best === undefined || at(item) > at(best) ? item : best), undefined);
}

export function summaryCard({ summaries, paperId, hasPdf, status }: SummaryCardInput): SummaryCard {
  if (status?.kind === "running") {
    return { kind: "running", id: status.id };
  }
  if (status?.kind === "queued") {
    return { kind: "queued", id: status.id, place: status.place };
  }
  const own = summaries.filter((summary) => summary.paperId === paperId);
  const waiting = newest(own.filter((summary) => summary.state === "pending"), (summary) => summary.proposedAt);
  if (waiting !== undefined) {
    return { kind: "pending", id: waiting.id, text: waiting.text };
  }
  const shown = newest(own.filter((summary) => summary.state === "verified"), (summary) => summary.verifiedAt ?? summary.proposedAt);
  if (shown !== undefined) {
    return { kind: "confirmed", text: shown.text, edited: shown.originalText !== undefined };
  }
  return { kind: "none", why: hasPdf ? null : "需要 PDF 才能寫摘要。" };
}

export function summaryReportLine(report: SummaryReport): string {
  if (!report.ok) {
    return report.message;
  }
  const done = "AI 寫好摘要了，等你確認。";
  return report.dropped === 0 ? done : `${done}有 ${String(report.dropped)} 句在原文找不到出處，已拿掉。`;
}
