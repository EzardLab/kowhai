import * as Y from "yjs";
import { withEditedDetails } from "./detail-edits";
import { requireMember } from "./members";
import { paperSchema } from "./schemas";
import {
  byTimeThenId,
  check,
  collectedPaperKey,
  collection,
  entry,
  fail,
  insertEntry,
  noteName,
  ok,
  parsedList,
  readAll,
  readEntry,
  setFields,
  transact,
  type Library,
} from "./store";
import type { CslItem, Paper, Result } from "./types";

export interface NewPaper {
  readonly csl: CslItem;
  readonly doi?: string;
  readonly arxivId?: string;
  readonly sha256?: string;
  readonly driveFileId?: string;
  readonly pageCount?: number;
}

export interface PaperFile {
  readonly sha256?: string;
  readonly driveFileId?: string;
  readonly pageCount?: number;
}

const paperFileSchema = paperSchema.pick({ sha256: true, driveFileId: true, pageCount: true });

export function addPaper(library: Library, by: string, input: NewPaper): Result<Paper> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  return insertPaper(library, { ...input, addedBy: by });
}

export function insertPaper(library: Library, input: NewPaper & { readonly addedBy: string; readonly fromCandidate?: string }): Result<Paper> {
  const checked = check(paperSchema, { ...input, id: library.newId(), addedAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const paper = checked.value;
  transact(library, () => {
    insertEntry(library, "papers", paper.id, paper);
  });
  return ok(paper);
}

export function getPaper(library: Library, id: string): Paper | undefined {
  const parsed = paperSchema.safeParse(withEditedDetails(readEntry(library, "papers", id)));
  return parsed.success ? parsed.data : undefined;
}

export function listPapers(library: Library): Paper[] {
  return parsedList(paperSchema, readAll(library, "papers").map(withEditedDetails)).sort(byTimeThenId((paper) => paper.addedAt));
}

export function requirePaper(library: Library, id: string): Result<Paper> {
  const paper = getPaper(library, id);
  return paper === undefined ? fail("paper-not-found", `No paper ${id}`) : ok(paper);
}

export function setPaperFile(library: Library, id: string, file: PaperFile): Result<Paper> {
  const target = entry(library, "papers", id);
  const current = getPaper(library, id);
  if (target === undefined || current === undefined) {
    return fail("paper-not-found", `No paper ${id}`);
  }
  const checked = check(paperFileSchema, file);
  if (!checked.ok) {
    return checked;
  }
  transact(library, () => {
    setFields(target, Object.fromEntries(Object.entries(checked.value).filter(([, value]) => value !== undefined)));
  });
  return requirePaper(library, id);
}

export function removePaper(library: Library, id: string): Result<Paper> {
  const paper = getPaper(library, id);
  if (paper === undefined) {
    return fail("paper-not-found", `No paper ${id}`);
  }
  transact(library, () => {
    collection(library, "papers").delete(id);
    for (const name of ["annotations", "claims", "paperSummaries"] as const) {
      const items = collection(library, name);
      for (const [key, value] of items.entries()) {
        if (value instanceof Y.Map && value.get("paperId") === id) {
          items.delete(key);
        }
      }
    }
    for (const stored of collection(library, "paperCollections").values()) {
      if (stored instanceof Y.Map) {
        stored.delete(collectedPaperKey(id));
      }
    }
    for (const stored of collection(library, "comparisons").values()) {
      if (stored instanceof Y.Map) {
        stored.delete(collectedPaperKey(id));
      }
    }
    const cells = collection(library, "comparisonCells");
    for (const [key, value] of cells.entries()) {
      if (value instanceof Y.Map && value.get("paperId") === id) {
        cells.delete(key);
      }
    }
    const note = library.doc.getXmlFragment(noteName(id));
    if (note.length > 0) {
      note.delete(0, note.length);
    }
  });
  return ok(paper);
}

export function paperNote(library: Library, paperId: string): Y.XmlFragment | undefined {
  return getPaper(library, paperId) === undefined ? undefined : library.doc.getXmlFragment(noteName(paperId));
}
