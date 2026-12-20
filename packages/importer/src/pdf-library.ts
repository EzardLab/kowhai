import { addPaper, getMember, getPaper, listPapers, setPaperFile, type Library, type Paper } from "@kowhai/core";
import type { ImportedPaper } from "./csl";
import { matchingPaper } from "./dedupe";
import { paperFromFileName, paperFromPdfFile, type TitledPdf } from "./pdf-file-title";
import type { PdfFile } from "./pdf-import";
import type { PdfTitleHints } from "./pdf-metadata-title";

export type PdfAddOutcome =
  | { readonly kind: "added"; readonly paper: Paper }
  | { readonly kind: "attached"; readonly paper: Paper }
  | { readonly kind: "already-in-library"; readonly paper: Paper }
  | { readonly kind: "has-other-file"; readonly paper: Paper }
  | { readonly kind: "failed"; readonly message: string };

export function paperWithFile(library: Library, sha256: string): Paper | undefined {
  return listPapers(library).find((paper) => paper.sha256 === sha256);
}

export function importedPdfRefusal(library: Library, by: string, paper: ImportedPaper, sha256: string): PdfAddOutcome | undefined {
  if (getMember(library, by) === undefined) {
    return { kind: "failed", message: `No member ${by}` };
  }
  const sameFile = paperWithFile(library, sha256);
  if (sameFile !== undefined) {
    return { kind: "already-in-library", paper: sameFile };
  }
  const existing = matchingPaper(listPapers(library), paper);
  return existing?.sha256 === undefined ? undefined : { kind: "has-other-file", paper: existing };
}

export function addImportedPdf(library: Library, by: string, paper: ImportedPaper, file: PdfFile): PdfAddOutcome {
  const refused = importedPdfRefusal(library, by, paper, file.sha256);
  if (refused !== undefined) {
    return refused;
  }
  const existing = matchingPaper(listPapers(library), paper);
  if (existing !== undefined) {
    const attached = setPaperFile(library, existing.id, file);
    return attached.ok ? { kind: "attached", paper: attached.value } : { kind: "failed", message: attached.message };
  }
  const added = addPaper(library, by, { ...paper, ...file });
  return added.ok ? { kind: "added", paper: added.value } : { kind: "failed", message: added.message };
}

export function pdfPaperWithGuessedTitle(library: Library, by: string, fileName: string, hints: PdfTitleHints, sha256: string): TitledPdf {
  const titled = paperFromPdfFile(fileName, hints);
  if (titled.titleFrom === "pdf-metadata" && importedPdfRefusal(library, by, titled.paper, sha256)?.kind === "has-other-file") {
    return { paper: paperFromFileName(fileName), titleFrom: "file-name" };
  }
  return titled;
}

export interface ImportedFile {
  readonly sha256: string;
}

export interface ChosenFile {
  readonly sha256: string;
  readonly pageCount?: number;
}

export type FileAttachOutcome =
  | { readonly kind: "attached"; readonly paper: Paper }
  | { readonly kind: "already-attached"; readonly paper: Paper }
  | { readonly kind: "has-other-file"; readonly paper: Paper }
  | { readonly kind: "file-on-other-paper"; readonly paper: Paper }
  | { readonly kind: "not-in-library" }
  | { readonly kind: "failed"; readonly message: string };

export function attachImportedFile(library: Library, paper: ImportedPaper, file: ImportedFile): FileAttachOutcome {
  const target = matchingPaper(listPapers(library), paper);
  return target === undefined ? { kind: "not-in-library" } : attachTo(library, target, file);
}

export function importedFileRefusal(library: Library, paper: ImportedPaper, sha256: string): FileAttachOutcome | undefined {
  const target = matchingPaper(listPapers(library), paper);
  return target === undefined ? { kind: "not-in-library" } : refusal(library, target, sha256);
}

export function attachFileToPaper(library: Library, paperId: string, file: ChosenFile): FileAttachOutcome {
  const target = getPaper(library, paperId);
  return target === undefined ? { kind: "not-in-library" } : attachTo(library, target, file);
}

export function fileAttachRefusal(library: Library, paperId: string, sha256: string): FileAttachOutcome | undefined {
  const target = getPaper(library, paperId);
  return target === undefined ? { kind: "not-in-library" } : refusal(library, target, sha256);
}

function refusal(library: Library, target: Paper, sha256: string): FileAttachOutcome | undefined {
  if (target.sha256 === sha256) {
    return { kind: "already-attached", paper: target };
  }
  if (target.sha256 !== undefined) {
    return { kind: "has-other-file", paper: target };
  }
  const holder = paperWithFile(library, sha256);
  return holder === undefined ? undefined : { kind: "file-on-other-paper", paper: holder };
}

function attachTo(library: Library, target: Paper, file: ChosenFile): FileAttachOutcome {
  const refused = refusal(library, target, file.sha256);
  if (refused !== undefined) {
    return refused;
  }
  const attached = setPaperFile(library, target.id, file);
  return attached.ok ? { kind: "attached", paper: attached.value } : { kind: "failed", message: attached.message };
}
