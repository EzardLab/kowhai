import type { JobStatus } from "../tasks/job-status";
import type { ExtractClaimsReport } from "../../shared/claims";

export function extractionLine(report: ExtractClaimsReport): string {
  if (!report.ok) {
    return report.message;
  }
  if (report.proposed === 0) {
    return "AI 沒有找到有原文支持的論點。";
  }
  const waiting = `AI 提出 ${String(report.proposed)} 則論點，等你在「任務」確認。`;
  return report.flagged === 0 ? waiting : `${waiting}其中 ${String(report.flagged)} 則的引文和原文對不上，請特別留意。`;
}

export type ExtractButton =
  | { readonly kind: "ready" }
  | { readonly kind: "running-here"; readonly id: string }
  | { readonly kind: "queued-here"; readonly id: string; readonly place: number }
  | { readonly kind: "disabled"; readonly why: string };

export function extractButton(input: { readonly hasPdf: boolean; readonly status: JobStatus | null }): ExtractButton {
  if (input.status?.kind === "running") {
    return { kind: "running-here", id: input.status.id };
  }
  if (input.status?.kind === "queued") {
    return { kind: "queued-here", id: input.status.id, place: input.status.place };
  }
  return input.hasPdf ? { kind: "ready" } : { kind: "disabled", why: "需要 PDF 才能擷取論點。" };
}
