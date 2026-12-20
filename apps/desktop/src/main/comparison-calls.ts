import {
  addComparisonPapers,
  addComparisonQuestion,
  comparisonAnswer,
  createComparison,
  getComparison,
  getComparisonCell,
  getPaper,
  isPendingComparisonCell,
  listComparisonCells,
  listComparisons,
  rejectComparisonCell,
  removeComparison,
  removeComparisonPapers,
  removeComparisonQuestion,
  renameComparison,
  verifyComparisonCell,
  type AnyComparisonCell,
  type Comparison,
  type ComparisonCell,
  type Library,
  type LibraryError,
  type Member,
  type Result,
} from "@kowhai/core";
import {
  comparisonChannels,
  parseComparisonAction,
  parseComparisonExport,
  parseComparisonId,
  type ComparisonAction,
  type ComparisonCellView,
  type ComparisonExport,
  type ComparisonExportOutcome,
  type ComparisonOutcome,
  type ComparisonSummary,
  type ComparisonTable,
} from "../shared/comparisons";
import { serveLibraryCall, type IpcHandle, type LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";
import { comparisonFileName, comparisonText } from "./comparison-export";

export interface ComparisonHost {
  readonly library: Library;
  readonly owner: () => Member;
}

export interface ComparisonExportDeps {
  readonly chooseFile: (suggestedName: string) => Promise<string | undefined>;
  readonly writeText: (path: string, text: string) => Promise<void>;
}

function paperTitle(library: Library, paperId: string): string {
  const title = getPaper(library, paperId)?.csl.title;
  return title !== undefined && title.trim() !== "" ? title.trim() : "未命名論文";
}

function cellView(cell: AnyComparisonCell): ComparisonCellView {
  const base = {
    id: cell.id,
    paperId: cell.paperId,
    questionId: cell.questionId,
    text: cell.text,
    page: cell.page + 1,
    quote: cell.quote.exact,
    quoteCheck: cell.quoteCheck ?? "unchecked",
    state: cell.state,
  } as const;
  return cell.state === "verified" && cell.originalText !== undefined ? { ...base, originalText: cell.originalText } : base;
}

function pendingCells(library: Library, comparisonId: string): AnyComparisonCell[] {
  return listComparisonCells(library, { comparisonId, state: "pending" });
}

function tableOf(library: Library, comparison: Comparison): ComparisonTable {
  const answers: ComparisonCellView[] = [];
  for (const paperId of comparison.paperIds) {
    for (const question of comparison.questions) {
      const answer = comparisonAnswer(library, comparison.id, paperId, question.id);
      if (answer !== undefined) {
        answers.push(cellView(answer));
      }
    }
  }
  return {
    id: comparison.id,
    name: comparison.name,
    rows: comparison.paperIds.map((paperId) => ({ paperId, title: paperTitle(library, paperId), hasPdf: getPaper(library, paperId)?.sha256 !== undefined })),
    columns: comparison.questions.map((question) => ({ id: question.id, text: question.text })),
    answers,
    pending: pendingCells(library, comparison.id).map(cellView),
  };
}

export function comparisonTable(library: Library, id: string): ComparisonTable | null {
  const comparison = getComparison(library, id);
  return comparison === undefined ? null : tableOf(library, comparison);
}

export function listComparisonSummaries(library: Library): readonly ComparisonSummary[] {
  return listComparisons(library).map((comparison) => ({
    id: comparison.id,
    name: comparison.name,
    papers: comparison.paperIds.length,
    questions: comparison.questions.length,
    waiting: pendingCells(library, comparison.id).length,
  }));
}

const alreadyHandled = "這一格已經處理過，或已不存在。";

const invalidInput: Readonly<Record<ComparisonAction["kind"], string>> = {
  create: "比較表名稱要有 1 到 200 個字",
  rename: "比較表名稱要有 1 到 200 個字",
  remove: "沒辦法刪除這個比較表",
  "add-papers": "沒辦法加入這些論文",
  "remove-papers": "沒辦法移出這些論文",
  "add-question": "問題要有 1 到 500 個字",
  "replace-question": "問題要有 1 到 500 個字",
  "remove-question": "沒辦法刪除這個問題",
  confirm: "答案要有 1 到 2000 個字",
  reject: "退回要寫原因",
};

function message(error: LibraryError, action: ComparisonAction): string {
  switch (error) {
    case "invalid-input":
      return invalidInput[action.kind];
    case "comparison-not-found":
      return "找不到這個比較表，可能已經在另一台電腦刪掉了";
    case "question-not-found":
      return "找不到這個問題，可能已經在另一台電腦刪掉了";
    case "paper-not-found":
      return "找不到這篇論文，可能已經在另一台電腦刪掉了";
    case "cell-not-found":
    case "already-reviewed":
      return alreadyHandled;
    default:
      return "沒辦法改這個比較表";
  }
}

function pendingCell(library: Library, cellId: string): ComparisonCell<"pending"> | undefined {
  const cell = getComparisonCell(library, cellId);
  return cell !== undefined && isPendingComparisonCell(cell) ? cell : undefined;
}

function idOf<T extends { readonly id: string }>(result: Result<T>): Result<string> {
  return result.ok ? { ok: true, value: result.value.id } : result;
}

function replaceQuestion(host: ComparisonHost, id: string, questionId: string, text: string): Result<string> {
  const current = getComparison(host.library, id);
  if (current !== undefined && !current.questions.some((question) => question.id === questionId)) {
    return { ok: false, error: "question-not-found", message: `No question ${questionId}` };
  }
  const added = addComparisonQuestion(host.library, host.owner().id, id, text);
  if (!added.ok) {
    return added;
  }
  const removed = removeComparisonQuestion(host.library, id, questionId);
  return removed.ok ? { ok: true, value: added.value.id } : removed;
}

function run(host: ComparisonHost, action: ComparisonAction): Result<string> | undefined {
  const { library } = host;
  switch (action.kind) {
    case "create":
      return idOf(createComparison(library, host.owner().id, { name: action.name.trim(), paperIds: action.paperIds ?? [] }));
    case "rename":
      return idOf(renameComparison(library, action.id, action.name.trim()));
    case "remove":
      return idOf(removeComparison(library, action.id));
    case "add-papers":
      return idOf(addComparisonPapers(library, action.id, action.paperIds));
    case "remove-papers":
      return idOf(removeComparisonPapers(library, action.id, action.paperIds));
    case "add-question":
      return idOf(addComparisonQuestion(library, host.owner().id, action.id, action.text.trim()));
    case "replace-question":
      return replaceQuestion(host, action.id, action.questionId, action.text.trim());
    case "remove-question":
      return idOf(removeComparisonQuestion(library, action.id, action.questionId));
    case "confirm": {
      const cell = pendingCell(library, action.cellId);
      return cell === undefined ? undefined : idOf(verifyComparisonCell(library, cell, host.owner(), action.text === undefined ? undefined : { text: action.text.trim() }));
    }
    case "reject": {
      const cell = pendingCell(library, action.cellId);
      return cell === undefined ? undefined : idOf(rejectComparisonCell(library, cell, host.owner(), action.reason.trim()));
    }
  }
}

export function changeComparison(host: ComparisonHost, action: ComparisonAction): ComparisonOutcome {
  const result = run(host, action);
  if (result === undefined) {
    return { ok: false, message: alreadyHandled };
  }
  return result.ok ? { ok: true, id: result.value } : { ok: false, message: message(result.error, action) };
}

export async function exportComparison(host: ComparisonHost, request: ComparisonExport, deps: ComparisonExportDeps): Promise<ComparisonExportOutcome> {
  const table = comparisonTable(host.library, request.id);
  if (table === null) {
    return { kind: "failed", message: "找不到這個比較表" };
  }
  const path = await deps.chooseFile(comparisonFileName(table.name, request.format));
  if (path === undefined) {
    return { kind: "cancelled" };
  }
  try {
    await deps.writeText(path, comparisonText(table, request.format));
    return { kind: "saved", path };
  } catch (reason) {
    return { kind: "failed", message: `沒辦法存檔：${reason instanceof Error ? reason.message : String(reason)}` };
  }
}

export const comparisonListCall: LibraryCall<null, readonly ComparisonSummary[]> = {
  channel: comparisonChannels.list,
  parse: () => null,
  run: (host) => listComparisonSummaries(host.library),
};

export const comparisonTableCall: LibraryCall<string, ComparisonTable | null> = {
  channel: comparisonChannels.table,
  parse: parseComparisonId,
  run: (host, id) => comparisonTable(host.library, id),
};

export const comparisonChangeCall: LibraryCall<ComparisonAction, ComparisonOutcome> = {
  channel: comparisonChannels.change,
  parse: parseComparisonAction,
  run: changeComparison,
};

export function comparisonExportCall(deps: ComparisonExportDeps): LibraryCall<ComparisonExport, ComparisonExportOutcome> {
  return {
    channel: comparisonChannels.exportTable,
    parse: parseComparisonExport,
    run: (host, request) => exportComparison(host, request, deps),
  };
}

export function serveComparisons(ipc: IpcHandle, host: LibraryHost, deps: ComparisonExportDeps): void {
  serveLibraryCall(ipc, host, comparisonListCall);
  serveLibraryCall(ipc, host, comparisonTableCall);
  serveLibraryCall(ipc, host, comparisonChangeCall);
  serveLibraryCall(ipc, host, comparisonExportCall(deps));
}
