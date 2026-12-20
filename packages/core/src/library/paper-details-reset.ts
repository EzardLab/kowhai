import { z } from "zod";
import { detailKey, paperDetails, type PaperDetail } from "./detail-edits";
import { requirePaper } from "./papers";
import { check, entry, fail, transact, type Library } from "./store";
import type { Paper, Result } from "./types";

const detailListSchema = z.array(z.enum(paperDetails)).max(paperDetails.length);

export function resetPaperDetails(library: Library, paperId: string, details: readonly PaperDetail[]): Result<Paper> {
  const paper = requirePaper(library, paperId);
  if (!paper.ok) {
    return paper;
  }
  const checked = check(detailListSchema, details);
  if (!checked.ok) {
    return checked;
  }
  const target = entry(library, "papers", paperId);
  if (target === undefined) {
    return fail("paper-not-found", `No paper ${paperId}`);
  }
  const stored = paperDetails.filter((detail) => checked.value.includes(detail) && target.has(detailKey(detail)));
  if (stored.length === 0) {
    return paper;
  }
  transact(library, () => {
    for (const detail of stored) {
      target.delete(detailKey(detail));
    }
  });
  return requirePaper(library, paperId);
}
