import type { CslItem, CslValue, ImportedPaper } from "./csl";

export interface KnownPaper {
  readonly csl: CslItem;
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
}

export interface Duplicate {
  readonly paper: ImportedPaper;
  readonly matches: "library" | "earlier-in-file";
  readonly key: string;
}

export interface ImportPlan {
  readonly add: readonly ImportedPaper[];
  readonly duplicates: readonly Duplicate[];
}

function year(issued: CslValue | undefined): number | undefined {
  if (typeof issued !== "object" || issued === null || Array.isArray(issued)) {
    return undefined;
  }
  const parts = issued["date-parts"];
  if (!Array.isArray(parts)) {
    return undefined;
  }
  const first = parts[0];
  const value = Array.isArray(first) ? first[0] : undefined;
  return typeof value === "number" ? value : undefined;
}

export function titleKey(csl: CslItem): string | undefined {
  const words = csl.title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (words === "") {
    return undefined;
  }
  return `title:${words}|${year(csl["issued"]) ?? "?"}`;
}

export function paperKeys(paper: KnownPaper): string[] {
  const keys: string[] = [];
  if (paper.doi !== undefined) {
    keys.push(`doi:${paper.doi.toLowerCase()}`);
  }
  if (paper.arxivId !== undefined) {
    keys.push(`arxiv:${paper.arxivId.toLowerCase()}`);
  }
  if (keys.length === 0) {
    const title = titleKey(paper.csl);
    if (title !== undefined) {
      keys.push(title);
    }
  }
  return keys;
}

function allKeys(paper: KnownPaper): string[] {
  const title = titleKey(paper.csl);
  const strong = paperKeys(paper).filter((key) => !key.startsWith("title:"));
  return title === undefined ? strong : [...strong, title];
}

export function planImport(existing: readonly KnownPaper[], incoming: readonly ImportedPaper[]): ImportPlan {
  const library = new Set(existing.flatMap(allKeys));
  const fromFile = new Set<string>();
  const add: ImportedPaper[] = [];
  const duplicates: Duplicate[] = [];
  for (const paper of incoming) {
    const keys = paperKeys(paper);
    const inLibrary = keys.find((key) => library.has(key));
    const inFile = keys.find((key) => fromFile.has(key));
    if (inLibrary !== undefined) {
      duplicates.push({ paper, matches: "library", key: inLibrary });
      continue;
    }
    if (inFile !== undefined) {
      duplicates.push({ paper, matches: "earlier-in-file", key: inFile });
      continue;
    }
    add.push(paper);
    for (const key of allKeys(paper)) {
      fromFile.add(key);
    }
  }
  return { add, duplicates };
}

export function matchingPaper<T extends KnownPaper>(existing: readonly T[], incoming: KnownPaper): T | undefined {
  const keys = paperKeys(incoming);
  return existing.find((paper) => {
    const known = allKeys(paper);
    return keys.some((candidate) => known.includes(candidate));
  });
}

export function paperFinder<T extends KnownPaper>(existing: readonly T[]): (incoming: KnownPaper) => T | undefined {
  const byKey = new Map<string, T>();
  for (const paper of existing) {
    for (const key of allKeys(paper)) {
      if (!byKey.has(key)) {
        byKey.set(key, paper);
      }
    }
  }
  return (incoming) => paperKeys(incoming).map((key) => byKey.get(key)).find((found) => found !== undefined);
}
