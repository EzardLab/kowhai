export interface ImportProblemLine {
  readonly where: string;
  readonly message: string;
}

export interface ImportReport {
  readonly added: readonly string[];
  readonly repeated: readonly string[];
  readonly problems: readonly ImportProblemLine[];
  readonly folders?: readonly string[];
}

export interface ImportExportFileInput {
  readonly fileName: string;
  readonly text: string;
}

export interface ImportPdfInput {
  readonly fileName: string;
  readonly bytes: Uint8Array;
}

export interface ImportBridge {
  readonly exportFile: (input: ImportExportFileInput) => Promise<ImportReport>;
  readonly identifiers: (text: string) => Promise<ImportReport>;
  readonly pdf: (input: ImportPdfInput) => Promise<ImportReport>;
}

export const importChannels = {
  exportFile: "import:export-file",
  identifiers: "import:identifiers",
  pdf: "import:pdf",
} as const;

const isStringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isProblem = (value: unknown): value is ImportProblemLine =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "where") === "string" &&
  typeof Reflect.get(value, "message") === "string";

export function isImportReport(value: unknown): value is ImportReport {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const problems: unknown = Reflect.get(value, "problems");
  const folders: unknown = Reflect.get(value, "folders");
  return (
    (folders === undefined || isStringList(folders)) &&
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
  return typeof fileName === "string" && typeof text === "string" ? { fileName, text } : undefined;
}

export function parsePdfInput(value: unknown): ImportPdfInput | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const fileName: unknown = Reflect.get(value, "fileName");
  const bytes: unknown = Reflect.get(value, "bytes");
  return typeof fileName === "string" && bytes instanceof Uint8Array ? { fileName, bytes } : undefined;
}
