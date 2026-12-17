import { parseJson } from "@kowhai/core";
import { z } from "zod";
import { readBibtex } from "./boundaries/bibtex";
import { cleanCslItem, type ImportedPaper } from "./csl";
import { readZoteroRdf } from "./zotero-rdf";

export type ExportFormat = "csl-json" | "bibtex" | "zotero-rdf";

export interface ImportProblem {
  readonly where: string;
  readonly message: string;
}

export interface ImportedCollection {
  readonly key: string;
  readonly name: string;
  readonly parentKey?: string;
  readonly paperIndexes: readonly number[];
}

export interface ImportedAttachment {
  readonly paperIndex: number;
  readonly paths: readonly string[];
}

export type ExportResult =
  | {
      readonly ok: true;
      readonly format: ExportFormat;
      readonly papers: readonly ImportedPaper[];
      readonly collections: readonly ImportedCollection[];
      readonly attachments: readonly ImportedAttachment[];
      readonly problems: readonly ImportProblem[];
    }
  | { readonly ok: false; readonly message: string };

const cslJsonSchema = z.union([z.array(z.unknown()), z.object({ items: z.array(z.unknown()) }).transform((value) => value.items)]);

export function detectExportFormat(text: string, fileName?: string): ExportFormat | undefined {
  const lower = fileName?.toLowerCase() ?? "";
  if (lower.endsWith(".bib") || lower.endsWith(".bibtex")) {
    return "bibtex";
  }
  if (lower.endsWith(".json")) {
    return "csl-json";
  }
  if (lower.endsWith(".rdf")) {
    return "zotero-rdf";
  }
  const start = text.trimStart().replace(/^\uFEFF/, "");
  if (start.startsWith("<")) {
    return "zotero-rdf";
  }
  if (start.startsWith("[") || start.startsWith("{")) {
    return "csl-json";
  }
  if (/@\s*[A-Za-z]+\s*[{(]/.test(start)) {
    return "bibtex";
  }
  return undefined;
}

function where(item: unknown, index: number): string {
  if (typeof item === "object" && item !== null && "title" in item && typeof item.title === "string" && item.title.trim() !== "") {
    return item.title.trim().slice(0, 80);
  }
  if (typeof item === "object" && item !== null && "citation-key" in item && typeof item["citation-key"] === "string") {
    return item["citation-key"];
  }
  return `item ${index + 1}`;
}

interface Cleaned {
  readonly papers: readonly ImportedPaper[];
  readonly positions: readonly (number | undefined)[];
  readonly problems: readonly ImportProblem[];
}

function cleanItems(items: readonly unknown[], earlier: readonly ImportProblem[]): Cleaned {
  const papers: ImportedPaper[] = [];
  const positions: (number | undefined)[] = [];
  const problems: ImportProblem[] = [...earlier];
  items.forEach((item, index) => {
    const result = cleanCslItem(item);
    if (result.ok) {
      positions.push(papers.length);
      papers.push(result.paper);
    } else {
      positions.push(undefined);
      problems.push({ where: where(item, index), message: result.message });
    }
  });
  return { papers, positions, problems };
}

function clean(items: readonly unknown[], earlier: readonly ImportProblem[], format: ExportFormat): ExportResult {
  const { papers, problems } = cleanItems(items, earlier);
  return { ok: true, format, papers, collections: [], attachments: [], problems };
}

function readRdf(body: string): ExportResult {
  const read = readZoteroRdf(body);
  if (!read.ok) {
    return read;
  }
  if (read.items.length === 0 && read.collections.length === 0) {
    return { ok: false, message: "This Zotero RDF file has no papers." };
  }
  const { papers, positions, problems } = cleanItems(
    read.items.map((item) => item.csl),
    [],
  );
  const paperAt = new Map<string, number[]>();
  read.items.forEach((item, index) => {
    const position = positions[index];
    if (position !== undefined) {
      paperAt.set(item.key, [...(paperAt.get(item.key) ?? []), position]);
    }
  });
  const collections = read.collections.map((found) => ({
    key: found.key,
    name: found.name,
    ...(found.parentKey === undefined ? {} : { parentKey: found.parentKey }),
    paperIndexes: found.itemKeys.flatMap((key) => paperAt.get(key) ?? []),
  }));
  const attachments = read.items.flatMap((item, index) => {
    const position = positions[index];
    return position === undefined || item.files.length === 0 ? [] : [{ paperIndex: position, paths: item.files }];
  });
  return { ok: true, format: "zotero-rdf", papers, collections, attachments, problems };
}

export function parseZoteroExport(text: string, fileName?: string): ExportResult {
  const body = text.replace(/^\uFEFF/, "");
  const format = detectExportFormat(body, fileName);
  if (format === undefined) {
    return { ok: false, message: "This file is not a BibTeX, CSL JSON or Zotero RDF export." };
  }
  if (format === "zotero-rdf") {
    return readRdf(body);
  }
  if (format === "csl-json") {
    const parsed = parseJson(cslJsonSchema, body);
    if (!parsed.ok) {
      return { ok: false, message: `This CSL JSON file could not be read: ${parsed.error}` };
    }
    return clean(parsed.value, [], format);
  }
  const { items, problems } = readBibtex(body);
  if (items.length === 0 && problems.length === 0) {
    return { ok: false, message: "This BibTeX file has no entries." };
  }
  return clean(items, problems, format);
}
