import { detailEdits, detailKey, paperDetails, paperDetailsEditSchema, type DetailEdit, type PaperAuthor, type PaperDetail, type PaperDetailValues } from "./detail-edits";
import { requireMember } from "./members";
import { requirePaper } from "./papers";
import { check, entry, fail, ok, readEntry, transact, type Library } from "./store";
import type { Paper, Result } from "./types";

export interface PaperDetailsEdit {
  readonly title?: string;
  readonly authors?: readonly PaperAuthor[];
  readonly year?: number | null;
  readonly venue?: string | null;
  readonly doi?: string | null;
  readonly abstract?: string | null;
}

function yearOf(issued: unknown): number | null {
  if (typeof issued !== "object" || issued === null) {
    return null;
  }
  const parts: unknown = Reflect.get(issued, "date-parts");
  const first: unknown = Array.isArray(parts) ? parts[0] : undefined;
  const year: unknown = Array.isArray(first) ? first[0] : undefined;
  return typeof year === "number" ? year : null;
}

function current(paper: Paper, detail: PaperDetail): unknown {
  const csl = paper.csl;
  switch (detail) {
    case "title":
      return csl.title;
    case "authors":
      return csl["author"] ?? [];
    case "year":
      return yearOf(csl["issued"]);
    case "venue":
      return csl["container-title"] ?? null;
    case "doi":
      return paper.doi ?? null;
    case "abstract":
      return csl["abstract"] ?? null;
  }
}

function comparable(detail: PaperDetail, value: unknown): string {
  const text = JSON.stringify(value);
  return detail === "doi" ? text.toLowerCase() : text;
}

export function editPaperDetails(library: Library, by: string, paperId: string, edit: PaperDetailsEdit): Result<Paper> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const paper = requirePaper(library, paperId);
  if (!paper.ok) {
    return paper;
  }
  const checked = check(paperDetailsEditSchema, edit);
  if (!checked.ok) {
    return checked;
  }
  const target = entry(library, "papers", paperId);
  if (target === undefined) {
    return fail("paper-not-found", `No paper ${paperId}`);
  }
  const values: PaperDetailValues = checked.value;
  const changed = paperDetails.filter(
    (detail) => values[detail] !== undefined && comparable(detail, values[detail]) !== comparable(detail, current(paper.value, detail)),
  );
  if (changed.length === 0) {
    return paper;
  }
  const at = library.now();
  transact(library, () => {
    for (const detail of changed) {
      target.set(detailKey(detail), { value: values[detail], by, at });
    }
  });
  return requirePaper(library, paperId);
}

export function paperDetailEdits(library: Library, paperId: string): Partial<Record<PaperDetail, DetailEdit>> {
  return detailEdits(readEntry(library, "papers", paperId));
}
