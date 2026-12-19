import type { LibraryCollectionRecord } from "../../shared/bridge";
import { collectionPath } from "./collections";
import { descendantIds } from "./folder-actions";

export type LibraryFolder =
  | { readonly kind: "all" }
  | { readonly kind: "unfiled" }
  | { readonly kind: "collection"; readonly id: string };

export const allPapers: LibraryFolder = { kind: "all" };

function held(collections: readonly LibraryCollectionRecord[]): ReadonlySet<string> {
  return new Set(collections.flatMap((collection) => collection.paperIds));
}

export function paperIdsUnder(collections: readonly LibraryCollectionRecord[], id: string): ReadonlySet<string> {
  const folders = new Set([id, ...descendantIds(collections, id)]);
  return held(collections.filter((collection) => folders.has(collection.id)));
}

export function shownFolder(collections: readonly LibraryCollectionRecord[], folder: LibraryFolder): LibraryFolder {
  if (folder.kind === "collection" && !collections.some((collection) => collection.id === folder.id)) {
    return allPapers;
  }
  return folder;
}

export function papersInFolder<Paper extends { readonly id: string }>(
  papers: readonly Paper[],
  collections: readonly LibraryCollectionRecord[],
  folder: LibraryFolder,
): readonly Paper[] {
  const shown = shownFolder(collections, folder);
  switch (shown.kind) {
    case "all":
      return papers;
    case "unfiled": {
      const filed = held(collections);
      return papers.filter((paper) => !filed.has(paper.id));
    }
    case "collection": {
      const ids = paperIdsUnder(collections, shown.id);
      return papers.filter((paper) => ids.has(paper.id));
    }
  }
}

export function folderTitle(collections: readonly LibraryCollectionRecord[], folder: LibraryFolder): string {
  const shown = shownFolder(collections, folder);
  switch (shown.kind) {
    case "all":
      return "全部論文";
    case "unfiled":
      return "未分類";
    case "collection":
      return collectionPath(collections, shown.id).join(" / ");
  }
}

export function unfiledCount(papers: readonly { readonly id: string }[], collections: readonly LibraryCollectionRecord[]): number {
  return papersInFolder(papers, collections, { kind: "unfiled" }).length;
}
