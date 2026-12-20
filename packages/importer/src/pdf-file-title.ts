import type { ImportedPaper } from "./csl";
import { titleFromPdfMetadata, type PdfTitleHints } from "./pdf-metadata-title";

export const untitledPdf = "未命名的 PDF";

const pdfEnding = /\.pdf$/iu;

export function titleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/u).pop() ?? "";
  const title = base.replace(pdfEnding, "").replaceAll("_", " ").replace(/\s+/gu, " ").trim();
  return title === "" ? untitledPdf : title;
}

export function paperFromFileName(fileName: string): ImportedPaper {
  return { csl: { type: "article", title: titleFromFileName(fileName) } };
}

export type PdfTitleSource = "pdf-metadata" | "file-name";

export interface TitledPdf {
  readonly paper: ImportedPaper;
  readonly titleFrom: PdfTitleSource;
}

export function paperFromPdfFile(fileName: string, hints: PdfTitleHints): TitledPdf {
  const stored = titleFromPdfMetadata(hints, fileName);
  return stored === undefined
    ? { paper: paperFromFileName(fileName), titleFrom: "file-name" }
    : { paper: { csl: { type: "article", title: stored } }, titleFrom: "pdf-metadata" };
}
