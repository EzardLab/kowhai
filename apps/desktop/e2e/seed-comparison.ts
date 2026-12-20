import { writeFileSync } from "node:fs";
import { addComparisonQuestion, addPaper, createComparison, ensureMember, openLibrary, proposeComparisonCells, startJob } from "@kowhai/core";
import { encodeDeviceFile, sha256Of } from "@kowhai/sync";
import * as Y from "yjs";

export interface SeedCell {
  readonly text: string;
  readonly page: number;
  readonly exact: string;
}

export interface SeedComparison {
  readonly name: string;
  readonly question: string;
  readonly paper: { readonly title: string; readonly pdf: Uint8Array };
  readonly otherTitle: string;
  readonly cells: readonly SeedCell[];
}

function value<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

export function writeComparisonLibrary(file: string, seed: SeedComparison): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-20T00:00:00.000Z", newId: () => `seed-${String((next += 1))}` });
  const owner = value(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = value(addPaper(library, owner.id, { csl: { type: "article-journal", title: seed.paper.title }, sha256: sha256Of(seed.paper.pdf) }));
  const other = value(addPaper(library, owner.id, { csl: { type: "article-journal", title: seed.otherTitle } }));
  const comparison = value(createComparison(library, owner.id, { name: seed.name, paperIds: [paper.id, other.id] }));
  const question = value(addComparisonQuestion(library, owner.id, comparison.id, seed.question));
  const job = value(startJob(library, owner.id, { kind: "extract-claims", paperIds: [paper.id] }));
  value(
    proposeComparisonCells(library, {
      jobId: job.id,
      comparisonId: comparison.id,
      cells: seed.cells.map((cell) => ({
        paperId: paper.id,
        questionId: question.id,
        text: cell.text,
        page: cell.page,
        quote: { exact: cell.exact, prefix: "", suffix: "" },
        quoteCheck: "matched" as const,
      })),
    }),
  );
  writeFileSync(file, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}

export interface SeedEmptyComparison {
  readonly name: string;
  readonly questions: readonly string[];
  readonly paper: { readonly title: string; readonly pdf: Uint8Array };
  readonly otherTitle: string;
}

export function writeEmptyComparisonLibrary(file: string, seed: SeedEmptyComparison): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-20T00:00:00.000Z", newId: () => `seed-${String((next += 1))}` });
  const owner = value(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = value(addPaper(library, owner.id, { csl: { type: "article-journal", title: seed.paper.title }, sha256: sha256Of(seed.paper.pdf) }));
  const other = value(addPaper(library, owner.id, { csl: { type: "article-journal", title: seed.otherTitle } }));
  value(createComparison(library, owner.id, { name: seed.name, paperIds: [paper.id, other.id], questions: [...seed.questions] }));
  writeFileSync(file, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}
