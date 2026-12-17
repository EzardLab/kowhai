import type { CslItem, NewPaper } from "@kowhai/core";
import { arxivIdFromDoi, cleanDoi, normalizeArxivId, normalizeDoi } from "./identifiers";

export type { CslItem };
export type CslValue = CslItem[string];

export type ImportedPaper = Pick<NewPaper, "csl" | "doi" | "arxivId">;

export type CleanResult =
  | { readonly ok: true; readonly paper: ImportedPaper }
  | { readonly ok: false; readonly message: string };

export const cslTypes: ReadonlySet<string> = new Set([
  "article", "article-journal", "article-magazine", "article-newspaper", "bill", "book", "broadcast", "chapter",
  "classic", "collection", "dataset", "document", "entry", "entry-dictionary", "entry-encyclopedia", "event",
  "figure", "graphic", "hearing", "interview", "legal_case", "legislation", "manuscript", "map", "motion_picture",
  "musical_score", "pamphlet", "paper-conference", "patent", "performance", "periodical", "personal_communication",
  "post", "post-weblog", "regulation", "report", "review", "review-book", "software", "song", "speech", "standard",
  "thesis", "treaty", "webpage",
]);

const typeAliases: ReadonlyMap<string, string> = new Map([
  ["journal-article", "article-journal"],
  ["proceedings-article", "paper-conference"],
  ["book-chapter", "chapter"],
  ["posted-content", "article"],
  ["dissertation", "thesis"],
  ["conference-paper", "paper-conference"],
  ["preprint", "article"],
]);

const stringVariables: ReadonlySet<string> = new Set([
  "abstract", "annote", "archive", "archive_collection", "archive_location", "archive-place", "authority",
  "call-number", "chapter-number", "citation-key", "citation-label", "collection-number", "collection-title",
  "container-title", "container-title-short", "dimensions", "division", "DOI", "edition", "event", "event-title",
  "event-place", "genre", "ISBN", "ISSN", "issue", "jurisdiction", "keyword", "language", "license", "medium",
  "note", "number", "number-of-pages", "number-of-volumes", "original-publisher", "original-publisher-place",
  "original-title", "page", "page-first", "part", "part-title", "PMCID", "PMID", "printing", "publisher",
  "publisher-place", "references", "reviewed-genre", "reviewed-title", "scale", "section", "source", "status",
  "supplement", "title", "title-short", "URL", "version", "volume", "volume-title", "volume-title-short",
]);

const joinedVariables: ReadonlySet<string> = new Set(["ISSN", "ISBN", "keyword"]);

const dateVariables: ReadonlySet<string> = new Set([
  "accessed", "available-date", "event-date", "issued", "original-date", "submitted",
]);

const nameVariables: ReadonlySet<string> = new Set([
  "author", "chair", "collection-editor", "compiler", "composer", "container-author", "contributor", "curator",
  "director", "editor", "editorial-director", "editor-translator", "executive-producer", "guest", "host",
  "illustrator", "interviewer", "narrator", "organizer", "original-author", "performer", "producer", "recipient",
  "reviewed-author", "script-writer", "series-creator", "translator",
]);

const nameParts = ["family", "given", "literal", "suffix", "dropping-particle", "non-dropping-particle"] as const;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function cleanString(key: string, value: unknown): string | undefined {
  if (typeof value === "string") {
    const text = key === "abstract" ? value.trim() : tidy(value);
    return text === "" ? undefined : text;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (Array.isArray(value)) {
    const parts = value.map((part) => cleanString(key, part)).filter((part) => part !== undefined);
    if (parts.length === 0) {
      return undefined;
    }
    return joinedVariables.has(key) ? parts.join(", ") : parts[0];
  }
  return undefined;
}

function cleanNames(value: unknown): CslValue[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const names: CslValue[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) {
      continue;
    }
    const name: Record<string, string> = {};
    for (const part of nameParts) {
      const text = cleanString(part, raw[part]);
      if (text !== undefined) {
        name[part] = text;
      }
    }
    if (name["family"] === undefined && name["literal"] === undefined) {
      if (name["given"] === undefined) {
        continue;
      }
      names.push({ literal: name["given"] });
      continue;
    }
    names.push(name);
  }
  return names.length === 0 ? undefined : names;
}

function datePart(value: unknown): number | undefined {
  const number = typeof value === "string" && /^-?\d+$/.test(value.trim()) ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) ? number : undefined;
}

function cleanDate(value: unknown): CslValue | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const date: Record<string, CslValue> = {};
  const rawParts = value["date-parts"];
  if (Array.isArray(rawParts)) {
    const ranges: number[][] = [];
    for (const range of rawParts) {
      if (!Array.isArray(range)) {
        continue;
      }
      const parts: number[] = [];
      for (const part of range.slice(0, 3)) {
        const number = datePart(part);
        if (number === undefined) {
          break;
        }
        parts.push(number);
      }
      if (parts.length > 0) {
        ranges.push(parts);
      }
    }
    if (ranges.length > 0) {
      date["date-parts"] = ranges;
    }
  }
  for (const key of ["literal", "raw", "season"] as const) {
    const text = cleanString(key, value[key]);
    if (text !== undefined) {
      date[key] = text;
    }
  }
  if (value["circa"] === true) {
    date["circa"] = true;
  }
  return Object.keys(date).length === 0 ? undefined : date;
}

function cleanType(value: unknown): string {
  if (typeof value !== "string") {
    return "document";
  }
  const type = value.trim();
  if (cslTypes.has(type)) {
    return type;
  }
  return typeAliases.get(type) ?? "document";
}

function arxivIdFromItem(fields: Readonly<Record<string, CslValue>>, doi: string | undefined): string | undefined {
  const fromDoi = doi === undefined ? undefined : arxivIdFromDoi(doi);
  if (fromDoi !== undefined) {
    return fromDoi;
  }
  const url = fields["URL"];
  if (typeof url === "string" && /arxiv\.org\/(abs|pdf)\//i.test(url)) {
    const fromUrl = normalizeArxivId(url.replace(/^http:/i, "https:"));
    if (fromUrl !== undefined) {
      return fromUrl.arxivId;
    }
  }
  for (const key of ["number", "note"] as const) {
    const text = fields[key];
    if (typeof text !== "string") {
      continue;
    }
    const match = /arxiv:\s*(\S+)/i.exec(text);
    const fromText = match?.[1] === undefined ? undefined : normalizeArxivId(match[1]);
    if (fromText !== undefined) {
      return fromText.arxivId;
    }
  }
  return undefined;
}

export function cleanCslItem(raw: unknown): CleanResult {
  if (!isRecord(raw)) {
    return { ok: false, message: "Not a CSL item" };
  }
  const fields: Record<string, CslValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (stringVariables.has(key)) {
      const text = cleanString(key, value);
      if (text !== undefined) {
        fields[key] = text;
      }
    } else if (nameVariables.has(key)) {
      const names = cleanNames(value);
      if (names !== undefined) {
        fields[key] = names;
      }
    } else if (dateVariables.has(key)) {
      const date = cleanDate(value);
      if (date !== undefined) {
        fields[key] = date;
      }
    }
  }
  const title = fields["title"];
  if (typeof title !== "string") {
    return { ok: false, message: "Missing title" };
  }
  const rawDoi = fields["DOI"];
  const written = typeof rawDoi === "string" ? cleanDoi(rawDoi) : undefined;
  const doi = written === undefined ? undefined : normalizeDoi(written);
  if (written === undefined) {
    delete fields["DOI"];
  } else {
    fields["DOI"] = written;
  }
  const arxivId = arxivIdFromItem(fields, doi);
  const csl: CslItem = { ...fields, type: cleanType(raw["type"]), title };
  const paper: ImportedPaper = {
    csl,
    ...(doi === undefined ? {} : { doi }),
    ...(arxivId === undefined ? {} : { arxivId }),
  };
  return { ok: true, paper };
}
