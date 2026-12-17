import { addPaper, getMember, listPapers, setPaperFile, type Library, type Paper } from "@kowhai/core";
import type { ImportedPaper } from "./csl";
import { matchingPaper } from "./dedupe";
import type { PdfFile } from "./pdf-import";

export type PdfAddOutcome =
  | { readonly kind: "added"; readonly paper: Paper }
  | { readonly kind: "attached"; readonly paper: Paper }
  | { readonly kind: "already-in-library"; readonly paper: Paper }
  | { readonly kind: "has-other-file"; readonly paper: Paper }
  | { readonly kind: "failed"; readonly message: string };

export function paperWithFile(library: Library, sha256: string): Paper | undefined {
  return listPapers(library).find((paper) => paper.sha256 === sha256);
}

export function addImportedPdf(library: Library, by: string, paper: ImportedPaper, file: PdfFile): PdfAddOutcome {
  if (getMember(library, by) === undefined) {
    return { kind: "failed", message: `No member ${by}` };
  }
  const sameFile = paperWithFile(library, file.sha256);
  if (sameFile !== undefined) {
    return { kind: "already-in-library", paper: sameFile };
  }
  const existing = matchingPaper(listPapers(library), paper);
  if (existing !== undefined) {
    if (existing.sha256 !== undefined) {
      return { kind: "has-other-file", paper: existing };
    }
    const attached = setPaperFile(library, existing.id, file);
    return attached.ok ? { kind: "attached", paper: attached.value } : { kind: "failed", message: attached.message };
  }
  const added = addPaper(library, by, { ...paper, ...file });
  return added.ok ? { kind: "added", paper: added.value } : { kind: "failed", message: added.message };
}
