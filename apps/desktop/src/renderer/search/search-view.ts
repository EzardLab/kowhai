import { searchKinds, type PaperField, type SearchHit, type SearchKind } from "../../shared/search";
import { pageLabel, type ReaderJump } from "../reader/reader-jump";

export const kindLabels: Readonly<Record<SearchKind, string>> = {
  paper: "論文",
  highlight: "標註",
  note: "筆記",
  claim: "AI 論點",
  "pdf-text": "PDF 內文",
};

const fieldLabels: Readonly<Record<PaperField, string>> = {
  title: "標題",
  authors: "作者",
  doi: "DOI",
  tags: "標籤",
};

export interface NumberedHit {
  readonly hit: SearchHit;
  readonly index: number;
}

export interface HitGroup {
  readonly kind: SearchKind;
  readonly label: string;
  readonly hits: readonly NumberedHit[];
}

export function groupHits(hits: readonly SearchHit[]): readonly HitGroup[] {
  let index = 0;
  const groups: HitGroup[] = [];
  for (const kind of searchKinds) {
    const ofKind = hits.filter((hit) => hit.kind === kind);
    if (ofKind.length > 0) {
      groups.push({ kind, label: kindLabels[kind], hits: ofKind.map((hit) => ({ hit, index: index++ })) });
    }
  }
  return groups;
}

export function orderedHits(groups: readonly HitGroup[]): readonly SearchHit[] {
  return groups.flatMap((group) => group.hits.map((each) => each.hit));
}

export function stepSelection(current: number, count: number, step: 1 | -1): number {
  if (count === 0) {
    return -1;
  }
  if (current < 0) {
    return step === 1 ? 0 : count - 1;
  }
  return (current + step + count) % count;
}

export function hitKey(hit: SearchHit): string {
  switch (hit.kind) {
    case "paper":
    case "note":
      return `${hit.kind}:${hit.paperId}`;
    case "highlight":
      return `${hit.kind}:${hit.annotationId}`;
    case "claim":
      return `${hit.kind}:${hit.claimId}`;
    case "pdf-text":
      return `${hit.kind}:${hit.paperId}:${String(hit.page)}`;
  }
}

export function hitMeta(hit: SearchHit): string {
  switch (hit.kind) {
    case "paper":
      return hit.field === "title" ? fieldLabels.title : `${fieldLabels[hit.field]} · ${hit.paperTitle}`;
    case "note":
      return `${hit.paperTitle} · 筆記`;
    case "highlight":
    case "claim":
    case "pdf-text":
      return `${hit.paperTitle} · ${pageLabel(hit.page)}`;
  }
}

export type SearchTarget =
  | { readonly kind: "open"; readonly paperId: string }
  | { readonly kind: "note"; readonly paperId: string }
  | { readonly kind: "jump"; readonly jump: ReaderJump };

export function searchTarget(hit: SearchHit): SearchTarget {
  switch (hit.kind) {
    case "paper":
      return { kind: "open", paperId: hit.paperId };
    case "note":
      return { kind: "note", paperId: hit.paperId };
    case "highlight":
      return { kind: "jump", jump: { paperId: hit.paperId, paperTitle: hit.paperTitle, annotationId: hit.annotationId, page: hit.page } };
    case "claim":
    case "pdf-text":
      return { kind: "jump", jump: { paperId: hit.paperId, paperTitle: hit.paperTitle, page: hit.page } };
  }
}

export type PdfSearchState =
  | { readonly kind: "idle" }
  | { readonly kind: "searching" }
  | { readonly kind: "done"; readonly searched: number; readonly skipped: number }
  | { readonly kind: "failed" };

export interface StatusInput {
  readonly query: string;
  readonly hits: number;
  readonly searching: boolean;
  readonly pdf: PdfSearchState;
  readonly error: string | null;
  readonly shortcut: string;
}

export function searchStatus({ query, hits, searching, pdf, error, shortcut }: StatusInput): string {
  const wanted = query.trim();
  if (wanted === "") {
    return `搜尋論文、標註、筆記、AI 論點和 PDF 內文。${shortcut} 隨時打開，↑ ↓ 選擇，Enter 前往，Esc 關閉。`;
  }
  if (error !== null) {
    return `搜尋失敗：${error}`;
  }
  if (searching) {
    return "正在搜尋…";
  }
  if (pdf.kind === "searching" || pdf.kind === "idle") {
    return "正在搜尋 PDF 內文…";
  }
  const parts = [
    hits === 0 ? `找不到「${wanted}」。` : "",
    pdf.kind === "failed" ? "PDF 內文搜尋失敗。" : "",
    pdf.kind === "done" && pdf.skipped > 0 ? `有 ${String(pdf.skipped)} 篇論文的 PDF 不在這台電腦上或讀不到文字，沒有搜尋它們的內文。` : "",
  ];
  return parts.join("");
}
