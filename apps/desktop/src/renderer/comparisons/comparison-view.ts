import type { LibraryCollectionRecord } from "../../shared/bridge";
import type { ComparisonCellView, ComparisonExportOutcome, ComparisonTable } from "../../shared/comparisons";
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
