export type ComparisonCellState = "pending" | "verified" | "rejected";

export type ComparisonQuoteCheck = "matched" | "other-page" | "not-found" | "too-short" | "unchecked";

export interface ComparisonSummary {
  readonly id: string;
  readonly name: string;
  readonly papers: number;
  readonly questions: number;
  readonly waiting: number;
}

export interface ComparisonRow {
  readonly paperId: string;
  readonly title: string;
}

export interface ComparisonColumn {
  readonly id: string;
  readonly text: string;
}

export interface ComparisonCellView {
  readonly id: string;
  readonly paperId: string;
  readonly questionId: string;
  readonly text: string;
  readonly page: number;
  readonly quote: string;
  readonly quoteCheck: ComparisonQuoteCheck;
  readonly state: ComparisonCellState;
  readonly originalText?: string;
}

export interface ComparisonTable {
  readonly id: string;
  readonly name: string;
  readonly rows: readonly ComparisonRow[];
  readonly columns: readonly ComparisonColumn[];
  readonly answers: readonly ComparisonCellView[];
  readonly pending: readonly ComparisonCellView[];
}

export type ComparisonAction =
  | { readonly kind: "create"; readonly name: string; readonly paperIds?: readonly string[] }
  | { readonly kind: "rename"; readonly id: string; readonly name: string }
  | { readonly kind: "remove"; readonly id: string }
  | { readonly kind: "add-papers"; readonly id: string; readonly paperIds: readonly string[] }
  | { readonly kind: "remove-papers"; readonly id: string; readonly paperIds: readonly string[] }
  | { readonly kind: "add-question"; readonly id: string; readonly text: string }
  | { readonly kind: "replace-question"; readonly id: string; readonly questionId: string; readonly text: string }
  | { readonly kind: "remove-question"; readonly id: string; readonly questionId: string }
  | { readonly kind: "confirm"; readonly cellId: string; readonly text?: string }
  | { readonly kind: "reject"; readonly cellId: string; readonly reason: string };

export type ComparisonOutcome = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly message: string };

export type ComparisonExportFormat = "csv" | "markdown";

export interface ComparisonExport {
  readonly id: string;
  readonly format: ComparisonExportFormat;
}

export type ComparisonExportOutcome =
  | { readonly kind: "saved"; readonly path: string }
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed"; readonly message: string };

export interface ComparisonsBridge {
  readonly list: () => Promise<readonly ComparisonSummary[]>;
  readonly table: (id: string) => Promise<ComparisonTable | null>;
  readonly change: (action: ComparisonAction) => Promise<ComparisonOutcome>;
  readonly exportTable: (request: ComparisonExport) => Promise<ComparisonExportOutcome>;
}

export const comparisonChannels = {
  list: "comparisons:list",
  table: "comparisons:table",
  change: "comparisons:change",
  exportTable: "comparisons:export",
} as const;

export const comparisonParts: readonly string[] = ["comparisons", "comparisonCells", "papers"];

const longestId = 200;
const longestText = 5000;
const mostPapers = 50_000;

const cellStates: readonly unknown[] = ["pending", "verified", "rejected"];
const quoteChecks: readonly unknown[] = ["matched", "other-page", "not-found", "too-short", "unchecked"];
const exportFormats: readonly unknown[] = ["csv", "markdown"];

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= longestId;

const isText = (value: unknown): value is string => typeof value === "string" && value.length <= longestText;

const isString = (value: unknown): value is string => typeof value === "string";

const isIds = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= mostPapers && value.every(isId);

const isCount = (value: unknown): boolean => typeof value === "number" && Number.isInteger(value) && value >= 0;

function at(value: object, key: string): unknown {
  return Reflect.get(value, key);
}

export function parseComparisonId(value: unknown): string | undefined {
  return isId(value) ? value : undefined;
}

export function parseComparisonAction(value: unknown): ComparisonAction | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const kind = at(value, "kind");
  const id = at(value, "id");
  const name = at(value, "name");
  const paperIds = at(value, "paperIds");
  const text = at(value, "text");
  const questionId = at(value, "questionId");
  const cellId = at(value, "cellId");
  const reason = at(value, "reason");
  switch (kind) {
    case "create":
      if (!isText(name)) {
        return undefined;
      }
      if (paperIds === undefined) {
        return { kind, name };
      }
      return isIds(paperIds) ? { kind, name, paperIds: [...paperIds] } : undefined;
    case "rename":
      return isId(id) && isText(name) ? { kind, id, name } : undefined;
    case "remove":
      return isId(id) ? { kind, id } : undefined;
    case "add-papers":
    case "remove-papers":
      return isId(id) && isIds(paperIds) ? { kind, id, paperIds: [...paperIds] } : undefined;
    case "add-question":
      return isId(id) && isText(text) ? { kind, id, text } : undefined;
    case "replace-question":
      return isId(id) && isId(questionId) && isText(text) ? { kind, id, questionId, text } : undefined;
    case "remove-question":
      return isId(id) && isId(questionId) ? { kind, id, questionId } : undefined;
    case "confirm":
      if (!isId(cellId)) {
        return undefined;
      }
      if (text === undefined) {
        return { kind, cellId };
      }
      return isText(text) ? { kind, cellId, text } : undefined;
    case "reject":
      return isId(cellId) && isText(reason) ? { kind, cellId, reason } : undefined;
    default:
      return undefined;
  }
}

export function parseComparisonExport(value: unknown): ComparisonExport | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = at(value, "id");
  const format = at(value, "format");
  if (!isId(id) || !exportFormats.includes(format)) {
    return undefined;
  }
  return { id, format: format === "csv" ? "csv" : "markdown" };
}

function isSummary(value: unknown): value is ComparisonSummary {
  return (
    isRecord(value) &&
    isId(at(value, "id")) &&
    isString(at(value, "name")) &&
    isCount(at(value, "papers")) &&
    isCount(at(value, "questions")) &&
    isCount(at(value, "waiting"))
  );
}

export function isComparisonSummaries(value: unknown): value is readonly ComparisonSummary[] {
  return Array.isArray(value) && value.every(isSummary);
}

function isRow(value: unknown): value is ComparisonRow {
  return isRecord(value) && isId(at(value, "paperId")) && isString(at(value, "title"));
}

function isColumn(value: unknown): value is ComparisonColumn {
  return isRecord(value) && isId(at(value, "id")) && isString(at(value, "text"));
}

function isCell(value: unknown): value is ComparisonCellView {
  if (!isRecord(value)) {
    return false;
  }
  const originalText = at(value, "originalText");
  const page = at(value, "page");
  return (
    isId(at(value, "id")) &&
    isId(at(value, "paperId")) &&
    isId(at(value, "questionId")) &&
    isString(at(value, "text")) &&
    typeof page === "number" &&
    Number.isInteger(page) &&
    page >= 1 &&
    isString(at(value, "quote")) &&
    quoteChecks.includes(at(value, "quoteCheck")) &&
    cellStates.includes(at(value, "state")) &&
    (originalText === undefined || isString(originalText))
  );
}

export function isComparisonTable(value: unknown): value is ComparisonTable {
  if (!isRecord(value)) {
    return false;
  }
  const rows = at(value, "rows");
  const columns = at(value, "columns");
  const answers = at(value, "answers");
  const pending = at(value, "pending");
  return (
    isId(at(value, "id")) &&
    isString(at(value, "name")) &&
    Array.isArray(rows) &&
    rows.every(isRow) &&
    Array.isArray(columns) &&
    columns.every(isColumn) &&
    Array.isArray(answers) &&
    answers.every(isCell) &&
    Array.isArray(pending) &&
    pending.every(isCell)
  );
}

export function isComparisonOutcome(value: unknown): value is ComparisonOutcome {
  if (!isRecord(value)) {
    return false;
  }
  const ok = at(value, "ok");
  return ok === true ? isId(at(value, "id")) : ok === false && isString(at(value, "message"));
}

export function isComparisonExportOutcome(value: unknown): value is ComparisonExportOutcome {
  if (!isRecord(value)) {
    return false;
  }
  switch (at(value, "kind")) {
    case "saved":
      return isString(at(value, "path"));
    case "cancelled":
      return true;
    case "failed":
      return isString(at(value, "message"));
    default:
      return false;
  }
}
