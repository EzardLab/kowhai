import {
  addToPaperCollection,
  createPaperCollection,
  listPaperCollections,
  listPapers,
  type Library,
} from "@kowhai/core";
import type { ImportedPaper } from "./csl";
import { paperFinder } from "./dedupe";
import type { ImportedCollection, ImportProblem } from "./zotero-export";

export interface FiledFolder {
  readonly path: readonly string[];
  readonly papers: number;
}

export interface FilingOutcome {
  readonly folders: readonly FiledFolder[];
  readonly created: number;
  readonly reused: number;
  readonly placed: number;
  readonly problems: readonly ImportProblem[];
}

const longestName = 100;

function orderedParentsFirst(collections: readonly ImportedCollection[]): ImportedCollection[] {
  const keys = new Set(collections.map((found) => found.key));
  const placed = new Set<string>();
  const ordered: ImportedCollection[] = [];
  let waiting = [...collections];
  while (waiting.length > 0) {
    const ready = waiting.filter(
      (found) => found.parentKey === undefined || !keys.has(found.parentKey) || placed.has(found.parentKey),
    );
    const next = ready.length > 0 ? ready : waiting.slice(0, 1);
    for (const found of next) {
      ordered.push(found);
      placed.add(found.key);
    }
    waiting = waiting.filter((found) => !placed.has(found.key));
  }
  return ordered;
}

export function fileImportedCollections(
  library: Library,
  by: string,
  papers: readonly ImportedPaper[],
  collections: readonly ImportedCollection[],
): FilingOutcome {
  const find = paperFinder(listPapers(library));
  const libraryIds = papers.map((paper) => find(paper)?.id);
  const placedAs = new Map<string, string>();
  const paths = new Map<string, readonly string[]>();
  const folders: FiledFolder[] = [];
  const problems: ImportProblem[] = [];
  let created = 0;
  let reused = 0;
  let placed = 0;
  for (const found of orderedParentsFirst(collections)) {
    const name = found.name.trim().slice(0, longestName).trim();
    if (name === "") {
      problems.push({ where: "collection", message: "A collection without a name was left out" });
      continue;
    }
    const parentId = found.parentKey === undefined ? undefined : placedAs.get(found.parentKey);
    const wanted = name.toLowerCase();
    const existing = listPaperCollections(library).find(
      (other) => other.parentId === parentId && other.name.toLowerCase() === wanted,
    );
    let id = existing?.id;
    if (id === undefined) {
      const made = createPaperCollection(library, by, name, parentId);
      if (!made.ok) {
        problems.push({ where: name, message: made.message });
        continue;
      }
      id = made.value.id;
      created += 1;
    } else {
      reused += 1;
    }
    placedAs.set(found.key, id);
    const path = [...(found.parentKey === undefined || parentId === undefined ? [] : (paths.get(found.parentKey) ?? [])), name];
    paths.set(found.key, path);
    const before = existing?.paperIds.length ?? 0;
    const paperIds = [...new Set(found.paperIndexes.map((index) => libraryIds[index]).filter((paperId) => paperId !== undefined))];
    if (paperIds.length === 0) {
      folders.push({ path, papers: before });
      continue;
    }
    const filled = addToPaperCollection(library, id, paperIds);
    if (filled.ok) {
      placed += filled.value.paperIds.length - before;
      folders.push({ path, papers: filled.value.paperIds.length });
    } else {
      problems.push({ where: name, message: filled.message });
      folders.push({ path, papers: before });
    }
  }
  return { folders, created, reused, placed, problems };
}
