import type { LibraryPaper } from "../library/papers";

export const shelfSize = 8;

export interface Shelf {
  readonly shown: readonly LibraryPaper[];
  readonly more: number;
}

export function shelfPapers(papers: readonly LibraryPaper[]): Shelf {
  const newestFirstFromAddedOrder = [...papers].reverse();
  return { shown: newestFirstFromAddedOrder.slice(0, shelfSize), more: Math.max(0, papers.length - shelfSize) };
}
