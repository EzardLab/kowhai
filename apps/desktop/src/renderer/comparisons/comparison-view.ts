import type { LibraryCollectionRecord } from "../../shared/bridge";
import type { CompareFillStart, ComparisonCellView, ComparisonExportOutcome, ComparisonFill, ComparisonTable } from "../../shared/comparisons";
import { collectionPath } from "../library/collections";
import { matchPapers, type LibraryPaper } from "../library/papers";

export interface CellContent {
  readonly answer: ComparisonCellView | undefined;
  readonly pending: readonly ComparisonCellView[];
}

const at = (paperId: string, questionId: string) => (cell: ComparisonCellView) => cell.paperId === paperId && cell.questionId === questionId;

export function cellAt(table: ComparisonTable, paperId: string, questionId: string): CellContent {
  return { answer: table.answers.find(at(paperId, questionId)), pending: table.pending.filter(at(paperId, questionId)) };
}

function inFolder(collections: readonly LibraryCollectionRecord[], folderId: string): ReadonlySet<string> {
  const folders = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of collections) {
      if (folder.parentId !== undefined && folders.has(folder.parentId) && !folders.has(folder.id)) {
        folders.add(folder.id);
        grew = true;
      }
    }
  }
  return new Set(collections.filter((folder) => folders.has(folder.id)).flatMap((folder) => folder.paperIds));
}

export interface PapersToAdd {
  readonly papers: readonly LibraryPaper[];
  readonly collections: readonly LibraryCollectionRecord[];
  readonly table: ComparisonTable;
  readonly folderId: string | null;
  readonly query: string;
}

export function papersToAdd({ papers, collections, table, folderId, query }: PapersToAdd): readonly LibraryPaper[] {
  const inTable = new Set(table.rows.map((row) => row.paperId));
  const fromSource = folderId === null ? undefined : inFolder(collections, folderId);
  return matchPapers(
    papers.filter((paper) => !inTable.has(paper.id) && (fromSource === undefined || fromSource.has(paper.id))),
    query,
  );
}

export interface FolderChoice {
  readonly id: string;
  readonly label: string;
}

export function folderChoices(collections: readonly LibraryCollectionRecord[]): readonly FolderChoice[] {
  return collections
    .map((folder) => ({ id: folder.id, label: collectionPath(collections, folder.id).join(" / ") }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function waitingLabel(waiting: number): string {
  return waiting === 0 ? "" : `${String(waiting)} 格待確認`;
}

export function exportNotice(outcome: ComparisonExportOutcome): string | null {
  switch (outcome.kind) {
    case "saved":
      return `已匯出到 ${outcome.path}`;
    case "cancelled":
      return null;
    case "failed":
      return outcome.message;
  }
}

export type FillBlock = "no-questions" | "no-pdf" | null;

export function tableFillBlock(table: ComparisonTable): FillBlock {
  if (table.columns.length === 0) {
    return "no-questions";
  }
  return table.rows.some((row) => row.hasPdf) ? null : "no-pdf";
}

export function fillBlockReason(block: FillBlock): string | undefined {
  switch (block) {
    case "no-questions":
      return "先寫下要比較的問題，AI 才知道要填什麼。";
    case "no-pdf":
      return "比較表裡的論文都沒有 PDF，AI 沒有內容可讀。";
    case null:
      return undefined;
  }
}

export const noPdfRow = "沒有 PDF，AI 會跳過這篇";

export interface Fills {
  readonly table: ComparisonFill | undefined;
  readonly rows: ReadonlyMap<string, ComparisonFill>;
}

export function fillsFor(fills: readonly ComparisonFill[], comparisonId: string): Fills {
  const mine = fills.filter((fill) => fill.comparisonId === comparisonId);
  const rows = new Map<string, ComparisonFill>();
  for (const fill of mine) {
    if (fill.paperId !== undefined) {
      rows.set(fill.paperId, fill);
    }
  }
  return { table: mine.find((fill) => fill.paperId === undefined), rows };
}

export function fillStatus(fill: ComparisonFill): string {
  return fill.state === "running" ? "AI 正在填寫…" : `排隊中，第 ${String(fill.place ?? 1)} 位`;
}

export function fillNotice(start: CompareFillStart): string {
  if (!start.ok) {
    return start.message;
  }
  const where = start.place === undefined ? "AI 開始填寫了" : `已排隊，第 ${String(start.place)} 位`;
  return `${where}。填好的格子會先等你確認，在「任務」可以看進度。`;
}
