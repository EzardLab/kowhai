import { createHash } from "node:crypto";
import type { ImportedPaper } from "./csl";
import { findIdentifiersInOrder, normalizeArxivId, type Identifier } from "./identifiers";
import type { LookupError, MetadataLookup } from "./lookup";

export type PageTextReader = (bytes: Uint8Array) => Promise<readonly string[]>;

export interface PdfFile {
  readonly sha256: string;
  readonly pageCount: number;
}

export type PdfIdentification =
  | { readonly ok: true; readonly file: PdfFile; readonly paper: ImportedPaper; readonly identifier: Identifier }
  | { readonly ok: false; readonly reason: "unreadable"; readonly sha256: string; readonly message: string }
  | { readonly ok: false; readonly reason: "no-identifier"; readonly file: PdfFile; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: "lookup-failed";
      readonly file: PdfFile;
      readonly message: string;
      readonly tried: readonly { readonly identifier: Identifier; readonly error: LookupError; readonly message: string }[];
    };

export const pagesSearched = 2;
export const maxLookups = 3;
export const charactersSearched = 50_000;

const arxivStamp = /arxiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-zA-Z-]+(?:\.[A-Za-z]{2})?\/\d{7}(?:v\d+)?)\s*\[[^\]\n]{1,40}\]/gi;
const doiBrokenAtLineEnd = /(10\.\d{4,9}\/(?:[^\s"<>]{0,300}[/\-_])?)[ \t]*\r?\n[ \t]*(?=[^\s"<>])/g;

export function pdfSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function key(identifier: Identifier): string {
  return identifier.kind === "doi" ? `doi:${identifier.doi}` : `arxiv:${identifier.arxivId}`;
}

function stamps(text: string): Identifier[] {
  const found: Identifier[] = [];
  for (const match of text.matchAll(arxivStamp)) {
    const id = normalizeArxivId(match[1] ?? "");
    if (id !== undefined) {
      found.push({ kind: "arxiv", ...id });
    }
  }
  return found;
}

export function pdfIdentifiers(pages: readonly string[]): Identifier[] {
  const searched = pages.slice(0, pagesSearched).map((page) => page.slice(0, charactersSearched).replace(doiBrokenAtLineEnd, "$1"));
  const ordered = [...searched.flatMap(stamps), ...searched.flatMap(findIdentifiersInOrder)];
  const seen = new Set<string>();
  return ordered.filter((identifier) => {
    const identifierKey = key(identifier);
    if (seen.has(identifierKey)) {
      return false;
    }
    seen.add(identifierKey);
    return true;
  });
}

function label(identifier: Identifier): string {
  return identifier.kind === "doi" ? identifier.doi : `arXiv:${identifier.arxivId}`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function identifyPdf(bytes: Uint8Array, readPages: PageTextReader, lookup: MetadataLookup): Promise<PdfIdentification> {
  const sha256 = pdfSha256(bytes);
  let pages: readonly string[];
  try {
    pages = await readPages(bytes);
  } catch (error) {
    return { ok: false, reason: "unreadable", sha256, message: `Could not read the PDF: ${describe(error)}` };
  }
  if (pages.length === 0) {
    return { ok: false, reason: "unreadable", sha256, message: "The PDF has no pages" };
  }
  const file: PdfFile = { sha256, pageCount: pages.length };
  const candidates = pdfIdentifiers(pages);
  if (candidates.length === 0) {
    return { ok: false, reason: "no-identifier", file, message: `No DOI or arXiv id on the first ${pagesSearched} pages` };
  }
  const tried: { identifier: Identifier; error: LookupError; message: string }[] = [];
  for (const identifier of candidates.slice(0, maxLookups)) {
    const result = identifier.kind === "doi" ? await lookup.byDoi(identifier.doi) : await lookup.byArxivId(identifier.arxivId);
    if (result.ok) {
      return { ok: true, file, paper: result.paper, identifier };
    }
    tried.push({ identifier, error: result.error, message: result.message });
  }
  return {
    ok: false,
    reason: "lookup-failed",
    file,
    message: `Could not look up ${tried.map((attempt) => label(attempt.identifier)).join(", ")}`,
    tried,
  };
}
