import type { ExtractClaimsReport } from "../../shared/claims";

export function extractionLine(report: ExtractClaimsReport): string {
  if (!report.ok) {
    return report.message;
  }
  if (report.proposed === 0) {
    return "AI 沒有找到有原文支持的論點。";
  }
  const waiting = `AI 提出 ${String(report.proposed)} 則論點，等你在「待確認」確認。`;
  return report.flagged === 0 ? waiting : `${waiting}其中 ${String(report.flagged)} 則的引文和原文對不上，請特別留意。`;
}

export type ExtractButton = { readonly kind: "ready" } | { readonly kind: "running-here" } | { readonly kind: "disabled"; readonly why: string };

export function extractButton(input: { readonly hasPdf: boolean; readonly running: string | null; readonly paperId: string }): ExtractButton {
  if (input.running === input.paperId) {
    return { kind: "running-here" };
  }
  if (!input.hasPdf) {
    return { kind: "disabled", why: "需要 PDF 才能擷取論點。" };
  }
  if (input.running !== null) {
    return { kind: "disabled", why: "AI 正在擷取另一篇論文的論點。" };
  }
  return { kind: "ready" };
}
