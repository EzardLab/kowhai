import type { Paper } from "@kowhai/core";
import { cslDateParts, cslNames, cslText, cslYear, type CslName } from "./csl-fields";

const entryTypes: Readonly<Record<string, string>> = {
  "article-journal": "article",
  "article-magazine": "article",
  "article-newspaper": "article",
  article: "misc",
  "paper-conference": "inproceedings",
  book: "book",
  chapter: "incollection",
  thesis: "phdthesis",
  report: "techreport",
  manuscript: "unpublished",
  "posted-content": "misc",
  dataset: "misc",
  webpage: "misc",
};

export function bibtexType(cslType: string, genre?: string): string {
  if (cslType === "thesis" && genre !== undefined && /master|碩士|硕士|修士/i.test(genre)) {
    return "mastersthesis";
  }
  return entryTypes[cslType] ?? "misc";
}

export function protectCase(title: string): string {
  return title
    .split(" ")
    .map((word, index) => {
      const letters = word.replace(/\\[a-z]+\{\}|\\./g, "");
      const capitals = index === 0 ? /\p{Lu}/u.test(letters.slice(1)) : /\p{Lu}/u.test(letters);
      return capitals ? `{${word}}` : word;
    })
    .join(" ");
}

export function escapeBibtex(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([{}&%$#_])/g, "\\$1")
    .replace(/\^/g, "\\^{}")
    .replace(/~/g, "\\~{}")
    .replace(/\\textbackslash\\\{\\\}/g, "\\textbackslash{}");
}

function personName(name: CslName): string {
  if (name.literal !== undefined && name.literal.trim() !== "") {
    return `{${escapeBibtex(name.literal.trim())}}`;
  }
  const family = escapeBibtex((name.family ?? "").trim());
  const given = escapeBibtex((name.given ?? "").trim());
  if (family === "") {
    return given;
  }
  return given === "" ? family : `${family}, ${given}`;
}

function names(paper: Paper, field: string): string | undefined {
  const list = cslNames(paper.csl, field);
  return list.length === 0 ? undefined : list.map(personName).join(" and ");
}

const monthMacros = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const macroFields = new Set(["month"]);

function isoDate(parts: readonly number[] | undefined): string | undefined {
  return parts?.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
}

function containerField(type: string): string {
  if (type === "inproceedings" || type === "incollection") {
    return "booktitle";
  }
  return type === "article" ? "journal" : "howpublished";
}

function fields(paper: Paper, type: string): [string, string][] {
  const csl = paper.csl;
  const text = (field: string): string | undefined => {
    const value = cslText(csl, field);
    return value === undefined ? undefined : escapeBibtex(value);
  };
  const doi = cslText(csl, "DOI") ?? paper.doi;
  const pages = cslText(csl, "page")?.replace(/\s*[-–—]+\s*/g, "--");
  const all: [string, string | undefined][] = [
    ["title", protectCase(escapeBibtex(csl.title))],
    ["author", names(paper, "author")],
    ["editor", names(paper, "editor")],
    [containerField(type), text("container-title")],
    ["year", cslYear(csl)],
    ["month", monthMacros[(cslDateParts(csl, "issued")?.[1] ?? 0) - 1]],
    ["volume", text("volume")],
    ["number", text("issue")],
    ["pages", pages === undefined ? undefined : escapeBibtex(pages)],
    [type === "phdthesis" || type === "mastersthesis" ? "school" : type === "techreport" ? "institution" : "publisher", text("publisher")],
    ["address", text("publisher-place")],
    ["doi", doi === undefined ? undefined : escapeBibtex(doi)],
    ["url", text("URL")],
    ["urldate", isoDate(cslDateParts(csl, "accessed"))],
    ["eprint", paper.arxivId],
    ["archiveprefix", paper.arxivId === undefined ? undefined : "arXiv"],
  ];
  return all.filter((pair): pair is [string, string] => pair[1] !== undefined && pair[1] !== "");
}

export function bibtexEntry(paper: Paper, key: string): string {
  const type = bibtexType(paper.csl.type, cslText(paper.csl, "genre"));
  const body = fields(paper, type)
    .map(([name, value]) => (macroFields.has(name) ? `  ${name} = ${value}` : `  ${name} = {${value}}`))
    .join(",\n");
  return `@${type}{${key},\n${body}\n}\n`;
}

export function toBibtex(papers: readonly Paper[], keys: ReadonlyMap<string, string>): string {
  return papers
    .map((paper) => {
      const key = keys.get(paper.id);
      return key === undefined ? "" : bibtexEntry(paper, key);
    })
    .filter((entry) => entry !== "")
    .join("\n");
}
