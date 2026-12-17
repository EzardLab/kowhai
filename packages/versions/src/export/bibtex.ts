import type { Paper } from "@kowhai/core";
import { cslNames, cslText, cslYear, type CslName } from "./csl-fields";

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

export function bibtexType(cslType: string): string {
  return entryTypes[cslType] ?? "misc";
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
  const doi = paper.doi ?? cslText(csl, "DOI");
  const pages = cslText(csl, "page")?.replace(/\s*[-–—]+\s*/g, "--");
  const all: [string, string | undefined][] = [
    ["title", escapeBibtex(csl.title)],
    ["author", names(paper, "author")],
    ["editor", names(paper, "editor")],
    [containerField(type), text("container-title")],
    ["year", cslYear(csl)],
    ["volume", text("volume")],
    ["number", text("issue")],
    ["pages", pages === undefined ? undefined : escapeBibtex(pages)],
    [type === "phdthesis" ? "school" : type === "techreport" ? "institution" : "publisher", text("publisher")],
    ["doi", doi === undefined ? undefined : escapeBibtex(doi)],
    ["url", text("URL")],
    ["eprint", paper.arxivId],
    ["archiveprefix", paper.arxivId === undefined ? undefined : "arXiv"],
  ];
  return all.filter((pair): pair is [string, string] => pair[1] !== undefined && pair[1] !== "");
}

export function bibtexEntry(paper: Paper, key: string): string {
  const type = bibtexType(paper.csl.type);
  const body = fields(paper, type)
    .map(([name, value]) => `  ${name} = {${value}}`)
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
