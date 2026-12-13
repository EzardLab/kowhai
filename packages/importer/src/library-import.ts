import { addPaper, listPapers, type Library, type Paper } from "@kowhai/core";
import type { ImportedPaper } from "./csl";
import { planImport, type Duplicate } from "./dedupe";

export interface ImportOutcome {
  readonly added: readonly Paper[];
  readonly duplicates: readonly Duplicate[];
  readonly failed: readonly { readonly paper: ImportedPaper; readonly message: string }[];
}

export function addImportedPapers(library: Library, by: string, papers: readonly ImportedPaper[]): ImportOutcome {
  const plan = planImport(listPapers(library), papers);
  const added: Paper[] = [];
  const failed: { paper: ImportedPaper; message: string }[] = [];
  for (const paper of plan.add) {
    const result = addPaper(library, by, paper);
    if (result.ok) {
      added.push(result.value);
    } else {
      failed.push({ paper, message: result.message });
    }
  }
  return { added, duplicates: plan.duplicates, failed };
}
