import type { CollectionOutcome } from "../../shared/collections-api";
import type { GuessedTitleSource, ImportReport } from "../../shared/import-api";

export interface DroppedFile {
  readonly name: string;
  readonly type: string;
}

export type DropState = "waiting" | "adding" | "added" | "repeated" | "failed";

export interface DropLine {
  readonly id: string;
  readonly name: string;
  readonly state: DropState;
  readonly detail: string;
}

const pdfName = /\.pdf$/iu;

export function carriesFiles(types: readonly string[]): boolean {
  return types.includes("Files");
}

export function isPdf(file: DroppedFile): boolean {
  return file.type === "application/pdf" || pdfName.test(file.name);
}

export function splitDrop<Dropped extends DroppedFile>(files: readonly Dropped[]): { readonly pdfs: readonly Dropped[]; readonly skipped: readonly string[] } {
  return { pdfs: files.filter(isPdf), skipped: files.filter((file) => !isPdf(file)).map((file) => file.name) };
}

export function skippedMessage(names: readonly string[]): string | null {
  return names.length === 0 ? null : `略過 ${String(names.length)} 個不是 PDF 的檔案：${names.join("、")}`;
}

export function waitingLine(id: string, name: string): DropLine {
  return { id, name, state: "waiting", detail: "等待中" };
}

export function isDone(line: DropLine): boolean {
  return line.state !== "waiting" && line.state !== "adding";
}

function guessNote(source: GuessedTitleSource | undefined): string {
  switch (source) {
    case undefined:
      return "";
    case "pdf-metadata":
      return "。前幾頁找不到 DOI 或 arXiv 編號，先用 PDF 檔內記的標題";
    case "file-name":
      return "。前幾頁找不到 DOI 或 arXiv 編號，先用檔名當標題";
  }
}

export function reportLine(line: DropLine, report: ImportReport): DropLine {
  const added = report.added[0];
  if (added !== undefined) {
    return { ...line, state: "added", detail: `已加入「${added}」${guessNote(report.titleGuessedFrom)}` };
  }
  const repeated = report.repeated[0];
  if (repeated !== undefined) {
    return { ...line, state: "repeated", detail: `已在書庫：「${repeated}」` };
  }
  const problem = report.problems[0];
  if (problem === undefined) {
    return { ...line, state: "failed", detail: "沒有加入，也沒有說明原因" };
  }
  return { ...line, state: "failed", detail: problem.where === line.name ? problem.message : `「${problem.where}」：${problem.message}` };
}

export function failedLine(line: DropLine, error: unknown): DropLine {
  return { ...line, state: "failed", detail: `沒有加入：${error instanceof Error ? error.message : String(error)}` };
}

export function filedLine(line: DropLine, folderName: string, outcome: CollectionOutcome): DropLine {
  const detail = outcome.ok ? `${line.detail}，放進「${folderName}」` : `${line.detail}；沒有放進「${folderName}」：${outcome.message}`;
  return { ...line, detail };
}

export function dropProgress(lines: readonly DropLine[]): string {
  if (lines.length === 0) {
    return "沒有可加入的 PDF";
  }
  const done = lines.filter(isDone);
  if (done.length < lines.length) {
    return `正在加入第 ${String(done.length + 1)} 個 PDF，共 ${String(lines.length)} 個`;
  }
  const count = (state: DropState): number => lines.filter((each) => each.state === state).length;
  const repeated = count("repeated");
  const failed = count("failed");
  return [
    `加入 ${String(count("added"))} 篇`,
    repeated === 0 ? null : `${String(repeated)} 篇已在書庫`,
    failed === 0 ? null : `${String(failed)} 個沒有加入`,
  ]
    .filter((part) => part !== null)
    .join("，");
}

export function overlayText(folderName: string | null): string {
  return folderName === null ? "放開來把 PDF 加入書庫" : `放開來把 PDF 加入「${folderName}」`;
}
