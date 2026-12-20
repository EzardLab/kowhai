export interface ImportProblemLine {
  readonly where: string;
  readonly message: string;
}

export interface ImportReport {
  readonly added: readonly string[];
  readonly repeated: readonly string[];
  readonly problems: readonly ImportProblemLine[];
  readonly folders?: readonly string[];
  readonly pdfs?: ImportedPdfCount;
  readonly paperIds?: readonly string[];
  readonly titleGuessedFrom?: GuessedTitleSource;
}

export type GuessedTitleSource = "pdf-metadata" | "file-name";

export interface ImportedPdfCount {
  readonly added: number;
  readonly missing: number;
}

export interface ImportExportFileInput {
  readonly fileName: string;
  readonly text: string;
  readonly path?: string;
}

export interface ImportPdfInput {
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly orFileName?: boolean;
  readonly batch?: string;
}

export interface AttachPdfInput {
  readonly paperId: string;
  readonly fileName: string;
  readonly bytes: Uint8Array;
}

export type AttachPdfResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface ImportBridge {
  readonly pathOf: (file: File) => string;
  readonly exportFile: (input: ImportExportFileInput) => Promise<ImportReport>;
  readonly identifiers: (text: string) => Promise<ImportReport>;
  readonly pdf: (input: ImportPdfInput) => Promise<ImportReport>;
  readonly attachPdf: (input: AttachPdfInput) => Promise<AttachPdfResult>;
}

export const importChannels = {
  exportFile: "import:export-file",
  identifiers: "import:identifiers",
  pdf: "import:pdf",
  attachPdf: "import:attach-pdf",
} as const;

const isStringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isProblem = (value: unknown): value is ImportProblemLine =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "where") === "string" &&
  typeof Reflect.get(value, "message") === "string";

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

const isPdfCount = (value: unknown): value is ImportedPdfCount =>
  typeof value === "object" && value !== null && isCount(Reflect.get(value, "added")) && isCount(Reflect.get(value, "missing"));

const isGuessedTitleSource = (value: unknown): value is GuessedTitleSource => value === "pdf-metadata" || value === "file-name";

export function isImportReport(value: unknown): value is ImportReport {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const problems: unknown = Reflect.get(value, "problems");
  const folders: unknown = Reflect.get(value, "folders");
  const pdfs: unknown = Reflect.get(value, "pdfs");
  const paperIds: unknown = Reflect.get(value, "paperIds");
  const titleGuessedFrom: unknown = Reflect.get(value, "titleGuessedFrom");
  return (
    (folders === undefined || isStringList(folders)) &&
    (pdfs === undefined || isPdfCount(pdfs)) &&
    (paperIds === undefined || isStringList(paperIds)) &&
    (titleGuessedFrom === undefined || isGuessedTitleSource(titleGuessedFrom)) &&
    isStringList(Reflect.get(value, "added")) &&
    isStringList(Reflect.get(value, "repeated")) &&
    Array.isArray(problems) &&
    problems.every(isProblem)
  );
}

export function parseExportFileInput(value: unknown): ImportExportFileInput | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const fileName: unknown = Reflect.get(value, "fileName");
  const text: unknown = Reflect.get(value, "text");
  const path: unknown = Reflect.get(value, "path");
  if (typeof fileName !== "string" || typeof text !== "string") {
    return undefined;
  }
  if (path === undefined) {
    return { fileName, text };
  }
  return typeof path === "string" ? { fileName, text, path } : undefined;
}

export function parsePdfInput(value: unknown): ImportPdfInput | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const fileName: unknown = Reflect.get(value, "fileName");
  const bytes: unknown = Reflect.get(value, "bytes");
  const orFileName: unknown = Reflect.get(value, "orFileName");
  const batch: unknown = Reflect.get(value, "batch");
  if (typeof fileName !== "string" || !(bytes instanceof Uint8Array)) {
    return undefined;
  }
  if ((orFileName !== undefined && typeof orFileName !== "boolean") || (batch !== undefined && !isBatch(batch))) {
    return undefined;
  }
  return { fileName, bytes, ...(orFileName === undefined ? {} : { orFileName }), ...(batch === undefined ? {} : { batch }) };
}

export function isBatch(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200;
}

export function parseAttachPdfInput(value: unknown): AttachPdfInput | undefined {
  const pdf = parsePdfInput(value);
  if (pdf === undefined || typeof value !== "object" || value === null) {
    return undefined;
  }
  const paperId: unknown = Reflect.get(value, "paperId");
  return typeof paperId === "string" && paperId !== "" ? { paperId, ...pdf } : undefined;
}

export function isAttachPdfResult(value: unknown): value is AttachPdfResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true || (ok === false && typeof Reflect.get(value, "message") === "string");
}
