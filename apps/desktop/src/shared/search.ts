export type SearchKind = "paper" | "highlight" | "note" | "claim" | "pdf-text";

export const searchKinds: readonly SearchKind[] = ["paper", "highlight", "note", "claim", "pdf-text"];

export type PaperField = "title" | "authors" | "doi" | "tags";

export interface Snippet {
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

interface HitBase {
  readonly paperId: string;
  readonly paperTitle: string;
  readonly snippet: Snippet;
}

export type PaperHit = HitBase & { readonly kind: "paper"; readonly field: PaperField };
export type HighlightHit = HitBase & { readonly kind: "highlight"; readonly annotationId: string; readonly page: number };
export type NoteHit = HitBase & { readonly kind: "note" };
export type ClaimHit = HitBase & { readonly kind: "claim"; readonly claimId: string; readonly page: number; readonly confirmed: boolean };
export type PdfTextHit = HitBase & { readonly kind: "pdf-text"; readonly page: number };

export type SearchHit = PaperHit | HighlightHit | NoteHit | ClaimHit | PdfTextHit;

export interface LibrarySearchResults {
  readonly query: string;
  readonly hits: readonly SearchHit[];
}

export interface PdfTextSearchResults {
  readonly query: string;
  readonly hits: readonly SearchHit[];
  readonly searched: number;
  readonly skipped: number;
}

export interface SearchBridge {
  readonly library: (query: string) => Promise<LibrarySearchResults>;
  readonly pdfText: (query: string) => Promise<PdfTextSearchResults>;
}

export const searchChannels = {
  library: "search:library",
  pdfText: "search:pdf-text",
} as const;

export const maxQueryLength = 200;

export function parseSearchQuery(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const query = value.trim();
  return query.length === 0 || query.length > maxQueryLength ? undefined : query;
}

export function queryWords(query: string): readonly string[] {
  return query
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word.length > 0);
}

export function flattenSpaces(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

export function matchesAll(text: string, words: readonly string[]): boolean {
  if (words.length === 0) {
    return false;
  }
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word));
}

function firstMatch(lower: string, words: readonly string[]): { readonly at: number; readonly length: number } | undefined {
  let found: { readonly at: number; readonly length: number } | undefined;
  for (const word of words) {
    const at = lower.indexOf(word);
    if (at >= 0 && (found === undefined || at < found.at)) {
      found = { at, length: word.length };
    }
  }
  return found;
}

export function snippetOf(text: string, words: readonly string[], radius = 40): Snippet | undefined {
  const flat = flattenSpaces(text);
  const lower = flat.toLowerCase();
  if (lower.length !== flat.length) {
    return undefined;
  }
  const found = firstMatch(lower, words);
  if (found === undefined) {
    return undefined;
  }
  const start = Math.max(0, found.at - radius);
  const end = Math.min(flat.length, found.at + found.length + radius * 2);
  return {
    before: `${start > 0 ? "…" : ""}${flat.slice(start, found.at)}`,
    match: flat.slice(found.at, found.at + found.length),
    after: `${flat.slice(found.at + found.length, end)}${end < flat.length ? "…" : ""}`,
  };
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function filledAt(value: object, key: string): boolean {
  return (stringAt(value, key) ?? "") !== "";
}

function pageAt(value: object, key: string): boolean {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "number" && Number.isInteger(field) && field >= 0;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isSnippet(value: unknown): value is Snippet {
  return isRecord(value) && stringAt(value, "before") !== undefined && stringAt(value, "match") !== undefined && stringAt(value, "after") !== undefined;
}

const paperFields: readonly string[] = ["title", "authors", "doi", "tags"];

export function isSearchHit(value: unknown): value is SearchHit {
  if (!isRecord(value) || !filledAt(value, "paperId") || stringAt(value, "paperTitle") === undefined || !isSnippet(Reflect.get(value, "snippet"))) {
    return false;
  }
  const kind: unknown = Reflect.get(value, "kind");
  switch (kind) {
    case "paper":
      return paperFields.includes(stringAt(value, "field") ?? "");
    case "highlight":
      return filledAt(value, "annotationId") && pageAt(value, "page");
    case "note":
      return true;
    case "claim":
      return filledAt(value, "claimId") && pageAt(value, "page") && isBoolean(Reflect.get(value, "confirmed"));
    case "pdf-text":
      return pageAt(value, "page");
    default:
      return false;
  }
}

function hitsAt(value: object): boolean {
  const hits: unknown = Reflect.get(value, "hits");
  return Array.isArray(hits) && hits.every(isSearchHit);
}

export function isLibrarySearchResults(value: unknown): value is LibrarySearchResults {
  return isRecord(value) && stringAt(value, "query") !== undefined && hitsAt(value);
}

export function isPdfTextSearchResults(value: unknown): value is PdfTextSearchResults {
  return isLibrarySearchResults(value) && pageAt(value, "searched") && pageAt(value, "skipped");
}
