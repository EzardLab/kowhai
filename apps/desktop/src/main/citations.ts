import { getAnnotation, getPaper, listAnnotations, listClaims, listPapers, paperNote, type Library, type Paper } from "@kowhai/core";
import { bibtexEntry, citationKeys, cslNames, cslText, cslYear, noteToMarkdown, type CslName } from "@kowhai/versions";
import type { CopyCitationRequest, CopyOutcome } from "../shared/citations";

const maxListedAuthors = 20;
const han = /\p{Script=Han}/u;

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function endWithStop(text: string): string {
  return /[.?!。？！]$/.test(text) ? text : `${text}.`;
}

function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter((part) => part !== "")
    .map((part) =>
      part
        .split("-")
        .map((piece) => {
          const letter = [...piece][0];
          return letter === undefined ? "" : `${letter.toUpperCase()}.`;
        })
        .filter((piece) => piece !== "")
        .join("-"),
    )
    .join(" ");
}

function referenceName(name: CslName): string {
  const literal = name.literal?.trim() ?? "";
  if (literal !== "") {
    return literal;
  }
  const family = name.family?.trim() ?? "";
  const given = name.given?.trim() ?? "";
  if (family === "" || given === "") {
    return family === "" ? given : family;
  }
  return han.test(family) || han.test(given) ? `${family}${given}` : `${family}, ${initials(given)}`;
}

function shortName(name: CslName): string {
  return [name.literal, name.family, name.given].map((part) => part?.trim() ?? "").find((part) => part !== "") ?? "";
}

function referenceAuthors(names: readonly CslName[]): string {
  const written = names.map(referenceName);
  if (written.length <= 1) {
    return written[0] ?? "";
  }
  if (written.length > maxListedAuthors) {
    return `${written.slice(0, maxListedAuthors - 1).join(", ")}, . . . ${written[written.length - 1] ?? ""}`;
  }
  return `${written.slice(0, -1).join(", ")}, & ${written[written.length - 1] ?? ""}`;
}

function source(paper: Paper): string | undefined {
  const csl = paper.csl;
  const container = cslText(csl, "container-title");
  if (container === undefined) {
    const publisher = cslText(csl, "publisher");
    return publisher === undefined ? undefined : endWithStop(oneLine(publisher));
  }
  const volume = cslText(csl, "volume");
  const issue = cslText(csl, "issue");
  const pages = cslText(csl, "page")?.replace(/\s*[-–—]+\s*/g, "–");
  const parts = [oneLine(container)];
  if (volume !== undefined) {
    parts.push(issue === undefined ? volume : `${volume}(${issue})`);
  }
  if (pages !== undefined) {
    parts.push(pages);
  }
  return endWithStop(parts.join(", "));
}

function link(paper: Paper): string | undefined {
  const doi = cslText(paper.csl, "DOI") ?? paper.doi;
  if (doi !== undefined) {
    return `https://doi.org/${doi}`;
  }
  const url = cslText(paper.csl, "URL");
  if (url !== undefined) {
    return url;
  }
  return paper.arxivId === undefined ? undefined : `https://arxiv.org/abs/${paper.arxivId}`;
}

function year(paper: Paper): string {
  return cslYear(paper.csl) ?? "n.d.";
}

export function apaReference(paper: Paper): string {
  const title = endWithStop(oneLine(paper.csl.title));
  const authors = referenceAuthors(cslNames(paper.csl, "author"));
  const head = authors === "" ? [title, `(${year(paper)}).`] : [endWithStop(authors), `(${year(paper)}).`, title];
  return [...head, source(paper), link(paper)].filter((part) => part !== undefined).join(" ");
}

export function inTextCitation(paper: Paper): string {
  const names = cslNames(paper.csl, "author").map(shortName);
  const [first, second] = names;
  const who =
    first === undefined ? oneLine(paper.csl.title) : names.length === 1 ? first : names.length === 2 ? `${first} & ${second ?? ""}` : `${first} et al.`;
  return `${who}, ${year(paper)}`;
}

export function paperCitation(library: Library, request: CopyCitationRequest): CopyOutcome {
  const paper = getPaper(library, request.paperId);
  if (paper === undefined) {
    return { ok: false, message: "書庫裡找不到這篇論文" };
  }
  if (request.style === "apa") {
    return { ok: true, text: apaReference(paper) };
  }
  const key = citationKeys(listPapers(library)).get(paper.id) ?? paper.id;
  return { ok: true, text: bibtexEntry(paper, key) };
}

function pageCitation(paper: Paper, page: number): string {
  return `(${inTextCitation(paper)}, p. ${String(page + 1)})`;
}

export function quoteCitation(library: Library, annotationId: string): CopyOutcome {
  const annotation = getAnnotation(library, annotationId);
  if (annotation === undefined) {
    return { ok: false, message: "書庫裡找不到這個標註" };
  }
  const paper = getPaper(library, annotation.paperId);
  if (paper === undefined) {
    return { ok: false, message: "書庫裡找不到這篇論文" };
  }
  const exact = oneLine(annotation.quote?.exact ?? "");
  if (exact === "") {
    return { ok: false, message: "這個標註沒有文字可以引用" };
  }
  return { ok: true, text: `"${exact}" ${pageCitation(paper, annotation.page)}` };
}

function quoted(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() === "" ? ">" : `> ${line.trim()}`))
    .join("\n");
}

export function paperNoteMarkdown(library: Library, paperId: string, viewerId: string): string | undefined {
  const paper = getPaper(library, paperId);
  if (paper === undefined) {
    return undefined;
  }
  const sections = [`# ${oneLine(paper.csl.title)}`, apaReference(paper)];
  const note = paperNote(library, paperId);
  const body = note === undefined ? "" : noteToMarkdown(note).trimEnd();
  if (body !== "") {
    sections.push("## 筆記", body);
  }
  const highlights = listAnnotations(library, paperId, viewerId).filter((annotation) => (annotation.quote?.exact.trim() ?? "") !== "");
  if (highlights.length > 0) {
    sections.push("## 標註");
    for (const annotation of highlights) {
      sections.push(`${quoted(annotation.quote?.exact ?? "")}\n>\n> ${pageCitation(paper, annotation.page)}`);
      const comment = annotation.comment.trim();
      if (comment !== "") {
        sections.push(comment);
      }
    }
  }
  const claims = listClaims(library, { paperId, state: "verified" });
  if (claims.length > 0) {
    sections.push("## 已確認的論點", claims.map((claim) => `- ${oneLine(claim.text)}（第 ${String(claim.page + 1)} 頁）\n  > ${oneLine(claim.quote.exact)}`).join("\n"));
  }
  return `${sections.join("\n\n")}\n`;
}

export function noteFileName(paper: Paper): string {
  const printable = [...oneLine(paper.csl.title)].filter((character) => character.charCodeAt(0) >= 32).join("");
  const base = oneLine(printable.replace(/[\\/:*?"<>|]/g, " "))
    .slice(0, 80)
    .trim();
  return `${base === "" ? "note" : base}.md`;
}
