import type { ReadingStatus } from "../../shared/reading-status-api";

export interface LibraryPaper {
  readonly id: string;
  readonly title: string;
  readonly authors: string;
  readonly shortAuthors?: string;
  readonly venue?: string;
  readonly year?: number;
  readonly doi?: string;
  readonly hasPdf: boolean;
  readonly tags: readonly string[];
  readonly personCount: number;
  readonly agentCount: number;
  readonly pendingCount: number;
  readonly reading?: ReadingStatus;
}

export function summarizeLibrary(papers: readonly LibraryPaper[]): string {
  if (papers.length === 0) {
    return "還沒有論文";
  }
  const pending = papers.reduce((sum, each) => sum + each.pendingCount, 0);
  const counts = `${papers.length} 篇，${papers.filter((each) => each.hasPdf).length} 篇有 PDF`;
  return pending === 0 ? counts : `${counts}，${pending} 筆 AI 擷取待確認`;
}

function searchableText(paper: LibraryPaper): string {
  return [paper.title, paper.authors, paper.venue ?? "", paper.doi ?? "", ...paper.tags].join("\n").toLowerCase();
}

export function matchPapers(papers: readonly LibraryPaper[], query: string): readonly LibraryPaper[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) {
    return papers;
  }
  return papers.filter((paper) => {
    const text = searchableText(paper);
    return words.every((word) => text.includes(word));
  });
}


export type SortKey = "added" | "title" | "pdf" | "author" | "year" | "venue";
export type SortDirection = "asc" | "desc";

export interface PaperSort {
  readonly key: SortKey;
  readonly direction: SortDirection;
}

export const defaultSort: PaperSort = { key: "added", direction: "desc" };

const sortKeys: readonly SortKey[] = ["added", "title", "pdf", "author", "year", "venue"];
const sortDirections: readonly SortDirection[] = ["asc", "desc"];
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function sortValue(paper: LibraryPaper, key: Exclude<SortKey, "added">): string | number | undefined {
  switch (key) {
    case "title":
      return paper.title;
    case "pdf":
      return Number(paper.hasPdf);
    case "author":
      return paper.shortAuthors;
    case "year":
      return paper.year;
    case "venue":
      return paper.venue;
  }
}

function compareValues(a: string | number, b: string | number): number {
  return typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b));
}

export function sortPapers(papers: readonly LibraryPaper[], sort: PaperSort): readonly LibraryPaper[] {
  const sign = sort.direction === "asc" ? 1 : -1;
  const added = papers.map((paper, order) => ({ paper, order }));
  const { key } = sort;
  if (key === "added") {
    return added.sort((a, b) => sign * (a.order - b.order)).map((each) => each.paper);
  }
  return added
    .sort((a, b) => {
      const left = sortValue(a.paper, key);
      const right = sortValue(b.paper, key);
      if (left === undefined || right === undefined) {
        const missing = Number(left === undefined) - Number(right === undefined);
        return missing === 0 ? b.order - a.order : missing;
      }
      return sign * compareValues(left, right) || b.order - a.order;
    })
    .map((each) => each.paper);
}

const firstDirection = (key: SortKey): SortDirection => (key === "title" || key === "author" || key === "venue" ? "asc" : "desc");

export function nextSort(current: PaperSort, key: SortKey): PaperSort {
  if (current.key !== key) {
    return { key, direction: firstDirection(key) };
  }
  return current.direction === firstDirection(key) ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : defaultSort;
}

function oneOf<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return options.find((option) => option === value);
}

export function formatSort(sort: PaperSort): string {
  return `${sort.key}:${sort.direction}`;
}

export function parseSort(saved: string | null): PaperSort {
  const [key, direction, ...rest] = (saved ?? "").split(":");
  const knownKey = oneOf(sortKeys, key);
  const knownDirection = oneOf(sortDirections, direction);
  return knownKey === undefined || knownDirection === undefined || rest.length > 0 ? defaultSort : { key: knownKey, direction: knownDirection };
}
