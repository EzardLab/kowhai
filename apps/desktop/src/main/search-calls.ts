import { listClaims, listPapers, listVisibleAnnotations, paperNote, type Library, type Member, type Paper } from "@kowhai/core";
import * as Y from "yjs";
import {
  matchesAll,
  parseSearchQuery,
  queryWords,
  searchChannels,
  snippetOf,
  type LibrarySearchResults,
  type PaperField,
  type PdfTextSearchResults,
  type SearchHit,
} from "../shared/search";
import type { IpcHandle } from "./library-calls";

export const hitsPerKind = 20;

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function textAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" && field.trim().length > 0 ? field.trim() : undefined;
}

function authorName(author: unknown): string | undefined {
  if (!isRecord(author)) {
    return undefined;
  }
  const parts = [textAt(author, "literal"), textAt(author, "given"), textAt(author, "family")].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(" ");
}

function authorsOf(paper: Paper): string {
  const authors: unknown = paper.csl["author"];
  return Array.isArray(authors) ? authors.map(authorName).filter((name) => name !== undefined).join(", ") : "";
}

function paperFields(paper: Paper): readonly (readonly [PaperField, string])[] {
  return [
    ["title", paper.csl.title],
    ["authors", authorsOf(paper)],
    ["doi", paper.doi ?? ""],
    ["tags", textAt(paper.csl, "keyword") ?? ""],
  ];
}

function paperHit(paper: Paper, words: readonly string[]): SearchHit | undefined {
  const fields = paperFields(paper);
  if (!matchesAll(fields.map(([, text]) => text).join("\n"), words)) {
    return undefined;
  }
  for (const [field, text] of fields) {
    const snippet = snippetOf(text, words);
    if (snippet !== undefined) {
      return { kind: "paper", paperId: paper.id, paperTitle: paper.csl.title, field, snippet };
    }
  }
  return undefined;
}

function deltaText(text: Y.XmlText): string {
  const delta: unknown = text.toDelta();
  if (!Array.isArray(delta)) {
    return "";
  }
  return delta
    .map((part: unknown) => {
      const insert: unknown = isRecord(part) ? Reflect.get(part, "insert") : undefined;
      return typeof insert === "string" ? insert : "";
    })
    .join("");
}

export function noteText(fragment: Y.XmlFragment): string {
  return fragment
    .toArray()
    .map((child) => {
      if (child instanceof Y.XmlText) {
        return deltaText(child);
      }
      if (child instanceof Y.XmlElement) {
        return `${noteText(child)}\n`;
      }
      return "";
    })
    .join("");
}

function collect<T>(items: readonly T[], limit: number, hitOf: (item: T) => SearchHit | undefined): readonly SearchHit[] {
  const hits: SearchHit[] = [];
  for (const item of items) {
    if (hits.length >= limit) {
      break;
    }
    const hit = hitOf(item);
    if (hit !== undefined) {
      hits.push(hit);
    }
  }
  return hits;
}

export function searchLibrary(library: Library, viewerId: string, query: string, limit = hitsPerKind): readonly SearchHit[] {
  const words = queryWords(query);
  if (words.length === 0) {
    return [];
  }
  const papers = listPapers(library);
  const titles = new Map(papers.map((paper) => [paper.id, paper.csl.title]));
  const found = (text: string) => (matchesAll(text, words) ? snippetOf(text, words) : undefined);
  const paperHits = collect(papers, limit, (paper) => paperHit(paper, words));
  const highlightHits = collect(listVisibleAnnotations(library, viewerId), limit, (annotation): SearchHit | undefined => {
    const paperTitle = titles.get(annotation.paperId);
    const snippet = paperTitle === undefined ? undefined : found([annotation.quote?.exact ?? "", annotation.comment].join("\n"));
    return paperTitle === undefined || snippet === undefined
      ? undefined
      : { kind: "highlight", paperId: annotation.paperId, paperTitle, annotationId: annotation.id, page: annotation.page, snippet };
  });
  const noteHits = collect(papers, limit, (paper): SearchHit | undefined => {
    const note = paperNote(library, paper.id);
    const snippet = note === undefined ? undefined : found(noteText(note));
    return snippet === undefined ? undefined : { kind: "note", paperId: paper.id, paperTitle: paper.csl.title, snippet };
  });
  const claimHits = collect(
    listClaims(library).filter((claim) => claim.state !== "rejected"),
    limit,
    (claim): SearchHit | undefined => {
      const paperTitle = titles.get(claim.paperId);
      const snippet = paperTitle === undefined ? undefined : found([claim.text, claim.quote.exact].join("\n"));
      return paperTitle === undefined || snippet === undefined
        ? undefined
        : { kind: "claim", paperId: claim.paperId, paperTitle, claimId: claim.id, page: claim.page, confirmed: claim.state === "verified", snippet };
    },
  );
  return [...paperHits, ...highlightHits, ...noteHits, ...claimHits];
}

export interface PdfTextHost {
  readonly library: Library;
  readonly readPaperFile: (sha256: string) => Promise<Uint8Array | undefined>;
}

export type ReadPages = (bytes: Uint8Array) => Promise<readonly string[]>;

export interface PdfTextLimits {
  readonly perPaper: number;
  readonly total: number;
}

const defaultLimits: PdfTextLimits = { perPaper: 5, total: 50 };

type LoadedText = { readonly kind: "read"; readonly pages: readonly string[] } | { readonly kind: "unreadable" } | { readonly kind: "not-here" };

export class PdfTextIndex {
  readonly #texts = new Map<string, Promise<LoadedText>>();
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly host: PdfTextHost,
    private readonly readPages: ReadPages,
    private readonly limits: PdfTextLimits = defaultLimits,
  ) {}

  #textOf(sha256: string): Promise<LoadedText> {
    const known = this.#texts.get(sha256);
    if (known !== undefined) {
      return known;
    }
    const loading = this.#queue.then(() => this.#load(sha256));
    this.#queue = loading;
    this.#texts.set(sha256, loading);
    return loading;
  }

  async #load(sha256: string): Promise<LoadedText> {
    const bytes = await this.host.readPaperFile(sha256).catch(() => undefined);
    if (bytes === undefined) {
      this.#texts.delete(sha256);
      return { kind: "not-here" };
    }
    try {
      return { kind: "read", pages: await this.readPages(bytes) };
    } catch {
      return { kind: "unreadable" };
    }
  }

  async search(query: string): Promise<PdfTextSearchResults> {
    const words = queryWords(query);
    const hits: SearchHit[] = [];
    let searched = 0;
    let skipped = 0;
    for (const paper of listPapers(this.host.library)) {
      if (paper.sha256 === undefined) {
        continue;
      }
      const text = await this.#textOf(paper.sha256);
      if (text.kind !== "read") {
        skipped += 1;
        continue;
      }
      searched += 1;
      let perPaper = 0;
      for (const [page, pageText] of text.pages.entries()) {
        if (perPaper >= this.limits.perPaper || hits.length >= this.limits.total) {
          break;
        }
        const snippet = matchesAll(pageText, words) ? snippetOf(pageText, words) : undefined;
        if (snippet !== undefined) {
          perPaper += 1;
          hits.push({ kind: "pdf-text", paperId: paper.id, paperTitle: paper.csl.title, page, snippet });
        }
      }
    }
    return { query, hits, searched, skipped };
  }
}

export interface SearchHost extends PdfTextHost {
  readonly owner: () => Member;
}

function parsed(channel: string, raw: unknown): string {
  const query = parseSearchQuery(raw);
  if (query === undefined) {
    throw new TypeError(`Unexpected input for ${channel}`);
  }
  return query;
}

export function serveSearch(ipc: IpcHandle, host: SearchHost, readPages: ReadPages): void {
  const index = new PdfTextIndex(host, readPages);
  ipc.handle(searchChannels.library, (_event, raw): LibrarySearchResults => {
    const query = parsed(searchChannels.library, raw);
    return { query, hits: searchLibrary(host.library, host.owner().id, query) };
  });
  ipc.handle(searchChannels.pdfText, (_event, raw) => index.search(parsed(searchChannels.pdfText, raw)));
}
