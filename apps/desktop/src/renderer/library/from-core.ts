import type { LibraryPapersSnapshot, PaperCsl } from "../../shared/bridge";
import type { LibraryPaper } from "./papers";

export type CoreLibraryData = LibraryPapersSnapshot;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function authorName(author: unknown): string | undefined {
  if (!isRecord(author)) {
    return undefined;
  }
  const literal = text(author["literal"]);
  if (literal !== undefined) {
    return literal;
  }
  const parts = [text(author["given"]), text(author["family"])].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(" ");
}

export function cslAuthors(csl: PaperCsl): string {
  const authors = csl["author"];
  const names = Array.isArray(authors) ? authors.map(authorName).filter((name) => name !== undefined) : [];
  return names.length === 0 ? "作者不明" : names.join(", ");
}

function shortName(author: unknown): string | undefined {
  if (!isRecord(author)) {
    return undefined;
  }
  return text(author["literal"]) ?? text(author["family"]) ?? text(author["given"]);
}

export function cslShortAuthors(csl: PaperCsl): string | undefined {
  const authors = csl["author"];
  const names = Array.isArray(authors) ? authors.map(shortName).filter((name) => name !== undefined) : [];
  const [first] = names;
  if (first === undefined) {
    return undefined;
  }
  return names.length > 1 ? `${first} 等` : first;
}

export function cslVenue(csl: PaperCsl): string | undefined {
  return text(csl["container-title-short"]) ?? text(csl["container-title"]);
}

export function cslYear(csl: PaperCsl): number | undefined {
  const issued = csl["issued"];
  if (!isRecord(issued)) {
    return undefined;
  }
  const parts = issued["date-parts"];
  const year: unknown = Array.isArray(parts) && Array.isArray(parts[0]) ? parts[0][0] : undefined;
  return typeof year === "number" && Number.isInteger(year) ? year : undefined;
}

export function cslTags(csl: PaperCsl): readonly string[] {
  const keyword = text(csl["keyword"]);
  return keyword === undefined ? [] : keyword.split(/[,;，、]/).map((tag) => tag.trim()).filter((tag) => tag.length > 0);
}

function countBy<T>(items: readonly T[], key: (item: T) => string): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  }
  return counts;
}

export function libraryPapers(data: CoreLibraryData): readonly LibraryPaper[] {
  const annotations = countBy(data.annotations, (annotation) => annotation.paperId);
  const liveClaims = countBy(
    data.claims.filter((claim) => claim.state !== "rejected"),
    (claim) => claim.paperId,
  );
  const pending = countBy(
    data.claims.filter((claim) => claim.state === "pending"),
    (claim) => claim.paperId,
  );
  return data.papers.map((paper) => {
    const venue = cslVenue(paper.csl) ?? (paper.arxivId === undefined ? undefined : `arXiv ${paper.arxivId}`);
    const year = cslYear(paper.csl);
    const shortAuthors = cslShortAuthors(paper.csl);
    return {
      id: paper.id,
      title: paper.csl.title,
      authors: cslAuthors(paper.csl),
      ...(shortAuthors === undefined ? {} : { shortAuthors }),
      ...(venue === undefined ? {} : { venue }),
      ...(year === undefined ? {} : { year }),
      ...(paper.doi === undefined ? {} : { doi: paper.doi }),
      hasPdf: paper.hasPdf,
      tags: cslTags(paper.csl),
      personCount: annotations.get(paper.id) ?? 0,
      agentCount: liveClaims.get(paper.id) ?? 0,
      pendingCount: pending.get(paper.id) ?? 0,
      ...(paper.reading === undefined || paper.reading === "unread" ? {} : { reading: paper.reading }),
    };
  });
}
