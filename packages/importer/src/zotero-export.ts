import { parseJson } from "@kowhai/core";
import { z } from "zod";
import { readBibtex } from "./boundaries/bibtex";
import { cleanCslItem, type ImportedPaper } from "./csl";

export type ExportFormat = "csl-json" | "bibtex";

export interface ImportProblem {
  readonly where: string;
  readonly message: string;
}

export type ExportResult =
  | {
      readonly ok: true;
      readonly format: ExportFormat;
      readonly papers: readonly ImportedPaper[];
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
  const start = text.trimStart().replace(/^\uFEFF/, "");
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

function clean(items: readonly unknown[], earlier: readonly ImportProblem[], format: ExportFormat): ExportResult {
  const papers: ImportedPaper[] = [];
  const problems: ImportProblem[] = [...earlier];
  items.forEach((item, index) => {
    const result = cleanCslItem(item);
    if (result.ok) {
      papers.push(result.paper);
    } else {
      problems.push({ where: where(item, index), message: result.message });
    }
  });
  return { ok: true, format, papers, problems };
}

export function parseZoteroExport(text: string, fileName?: string): ExportResult {
  const body = text.replace(/^\uFEFF/, "");
  const format = detectExportFormat(body, fileName);
  if (format === undefined) {
    return { ok: false, message: "This file is not a BibTeX or CSL JSON export." };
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
