import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  comparisonAnswer,
  currentSummary,
  getPaper,
  listAnnotations,
  listClaims,
  listComparisonCells,
  listComparisons,
  listMembers,
  listPaperCollections,
  listPapers,
  listSummaries,
  openLibrary,
  paperNote,
  type Annotation,
  type AnyClaim,
  type AnyPaperSummary,
  type Comparison,
  type Library,
  type Paper,
  type PaperCollection,
} from "@kowhai/core";
import { decodeDeviceFile, LocalPaperFiles } from "@kowhai/sync";
import { cslNames, cslText, cslYear, noteToMarkdown } from "@kowhai/versions";
import * as Y from "yjs";
import type { CommandOutput } from "./export-folder.ts";
import type { PageRange, ReadCommand } from "./read-args.ts";

export type PdfReader = (bytes: Uint8Array) => Promise<{ readonly ok: true; readonly pages: readonly string[] } | { readonly ok: false; readonly message: string }>;

export interface ReadLibraryOptions {
  readonly dataFolder: string;
  readonly readPdf: PdfReader;
  readonly maxCharacters?: number;
}

const ownerId = "owner";
const defaultMaxCharacters = 24_000;
const shortestIdStart = 4;
const maxFoundLines = 60;

function readOnly(): never {
  throw new Error("These commands read the library without changing it");
}

function codeOf(error: unknown): unknown {
  return error instanceof Error ? Reflect.get(error, "code") : undefined;
}

async function openSaved(dataFolder: string): Promise<Library | string> {
  const path = join(dataFolder, "library.kowhai");
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(path));
  } catch (error) {
    if (codeOf(error) === "ENOENT") {
      return `No library at ${path} yet.`;
    }
    throw error;
  }
  const update = decodeDeviceFile(bytes);
  if (update === undefined) {
    return `${path} is not a Kowhai library.`;
  }
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  return openLibrary(doc, { now: readOnly, newId: readOnly });
}

function plain(text: string): string {
  return text.replace(/\r\n?/gu, "\n").replace(/[\p{Cc}\p{Bidi_Control}]/gu, (found) => (found === "\n" || found === "\t" ? found : ""));
}

export function oneLine(text: string): string {
  return plain(text).replace(/\s+/gu, " ").trim();
}

function folded(text: string): string {
  return text.normalize("NFKC").toLowerCase();
}

function authorsOf(paper: Paper): readonly string[] {
  return cslNames(paper.csl, "author").map((name) => name.literal ?? [name.given, name.family].filter((part) => part !== undefined).join(" "));
}

function folderPath(folders: readonly PaperCollection[], folder: PaperCollection): string {
  const names = [folder.name];
  const seen = new Set([folder.id]);
  let parent = folders.find((each) => each.id === folder.parentId);
  while (parent !== undefined && !seen.has(parent.id)) {
    seen.add(parent.id);
    names.unshift(parent.name);
    const next = parent.parentId;
    parent = folders.find((each) => each.id === next);
  }
  return names.join(" / ");
}

function foldersOf(library: Library, paper: Paper): readonly string[] {
  const folders = listPaperCollections(library);
  return folders.filter((folder) => folder.paperIds.includes(paper.id)).map((folder) => folderPath(folders, folder));
}

function identifiers(paper: Paper): readonly string[] {
  return [...(paper.doi === undefined ? [] : [`doi:${paper.doi}`]), ...(paper.arxivId === undefined ? [] : [`arXiv:${paper.arxivId}`])];
}

function shortAuthors(paper: Paper): string {
  const authors = authorsOf(paper);
  return authors.length > 3 ? `${authors.slice(0, 3).join(", ")} and ${String(authors.length - 3)} more` : authors.join(", ");
}

function paperLines(paper: Paper): string {
  const facts = [shortAuthors(paper), cslText(paper.csl, "container-title"), cslYear(paper.csl), ...identifiers(paper), paper.sha256 === undefined ? "no PDF" : "PDF"];
  return `${paper.id}  ${oneLine(paper.csl.title)}\n    ${facts.filter((fact) => fact !== undefined && fact !== "").map((fact) => oneLine(fact ?? "")).join(" · ")}`;
}

function searchText(paper: Paper): string {
  const fields = ["container-title", "abstract", "keyword", "publisher"].map((field) => cslText(paper.csl, field) ?? "");
  return folded([paper.id, paper.csl.title, ...authorsOf(paper), cslYear(paper.csl) ?? "", ...identifiers(paper), ...fields].join("\n"));
}

function withSubfolders(folders: readonly PaperCollection[], roots: readonly PaperCollection[]): ReadonlySet<string> {
  const ids = new Set(roots.map((folder) => folder.id));
  let before = -1;
  while (before !== ids.size) {
    before = ids.size;
    for (const folder of folders) {
      if (folder.parentId !== undefined && ids.has(folder.parentId)) {
        ids.add(folder.id);
      }
    }
  }
  return ids;
}

function papersOutput(library: Library, command: Extract<ReadCommand, { kind: "papers" }>): CommandOutput {
  let papers = listPapers(library);
  let where = "in the library";
  if (command.folder !== undefined) {
    const wanted = folded(command.folder);
    const folders = listPaperCollections(library);
    const roots = folders.filter((folder) => folded(folder.name) === wanted || folded(folderPath(folders, folder)) === wanted);
    if (roots.length === 0) {
      return { ok: false, text: `No folder called ${command.folder}. \`folders\` lists them.` };
    }
    const ids = withSubfolders(folders, roots);
    const inside = new Set(folders.filter((folder) => ids.has(folder.id)).flatMap((folder) => folder.paperIds));
    papers = papers.filter((paper) => inside.has(paper.id));
    where = `in ${command.folder}`;
  }
  const words = command.words.map(folded);
  const found = words.length === 0 ? papers : papers.filter((paper) => words.every((word) => searchText(paper).includes(word)));
  const shown = found.slice(0, command.limit);
  const head = words.length === 0 ? `${String(papers.length)} papers ${where}.` : `${String(found.length)} of ${String(papers.length)} papers ${where} match.`;
  const rest = found.length > shown.length ? [`Showing the first ${String(shown.length)}. Add words, or use --limit.`] : [];
  return { ok: true, text: [head, ...rest, "", ...shown.map(paperLines)].join("\n").trimEnd() };
}

function foldersOutput(library: Library): CommandOutput {
  const folders = listPaperCollections(library);
  const lines = folders.map((folder) => `${oneLine(folderPath(folders, folder))}  (${String(folder.paperIds.length)} papers)`).sort((a, b) => a.localeCompare(b));
  return { ok: true, text: lines.length === 0 ? "No folders." : lines.join("\n") };
}

function findPaper(library: Library, wanted: string): Paper | string {
  const papers = listPapers(library);
  const exact = papers.find((paper) => paper.id === wanted);
  if (exact !== undefined) {
    return exact;
  }
  const key = folded(wanted).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:|arxiv:)/u, "");
  const found = papers.filter(
    (paper) =>
      paper.doi?.toLowerCase() === key ||
      paper.arxivId?.toLowerCase().replace(/v\d+$/u, "") === key.replace(/v\d+$/u, "") ||
      (wanted.length >= shortestIdStart && paper.id.startsWith(wanted)),
  );
  const [first] = found;
  if (first === undefined) {
    return `No paper ${wanted}. \`papers <words>\` finds its id.`;
  }
  return found.length === 1 ? first : [`${wanted} fits ${String(found.length)} papers:`, ...found.map(paperLines)].join("\n");
}

function counted(count: number, one: string): string {
  return `${String(count)} ${count === 1 ? one : `${one}s`}`;
}

function paperOutput(library: Library, paper: Paper): CommandOutput {
  const folders = foldersOf(library, paper);
  const note = noteText(library, paper);
  const abstract = cslText(paper.csl, "abstract");
  const rows: readonly (readonly [string, string | undefined])[] = [
    ["id", paper.id],
    ["title", paper.csl.title],
    ["authors", authorsOf(paper).join(", ")],
    ["published in", cslText(paper.csl, "container-title")],
    ["year", cslYear(paper.csl)],
    ["identifiers", identifiers(paper).join(", ")],
    ["folders", folders.join("; ")],
    ["PDF", paper.sha256 === undefined ? "none" : "yes, read it with `text`"],
    ["written on it", [counted(listAnnotations(library, paper.id, ownerId).length, "annotation"), counted(listClaims(library, { paperId: paper.id }).length, "claim"), note === "" ? "no note" : "a note"].join(", ")],
  ];
  const lines = rows.filter(([, value]) => value !== undefined && value !== "").map(([name, value]) => `${name}: ${oneLine(value ?? "")}`);
  return { ok: true, text: [...lines, ...(abstract === undefined ? [] : ["", "abstract:", plain(abstract)])].join("\n") };
}

function noteText(library: Library, paper: Paper): string {
  const note = paperNote(library, paper.id);
  return note === undefined ? "" : plain(noteToMarkdown(note)).trim();
}

function nameOf(library: Library, memberId: string): string {
  return listMembers(library).find((member) => member.id === memberId)?.name ?? memberId;
}

function annotationLines(library: Library, annotation: Annotation): string {
  const head = `page ${String(annotation.page + 1)}, ${annotation.kind} by ${oneLine(nameOf(library, annotation.authorId))}`;
  const quote = annotation.quote === undefined ? [] : [`  quote: ${oneLine(annotation.quote.exact)}`];
  const comment = annotation.comment.trim() === "" ? [] : [`  ${annotation.kind === "text" ? "text" : "comment"}: ${oneLine(annotation.comment)}`];
  const replies = annotation.replies.map((reply) => `  reply by ${oneLine(nameOf(library, reply.authorId))}: ${oneLine(reply.text)}`);
  return [head, ...quote, ...comment, ...replies].join("\n");
}

function annotationsOutput(library: Library, paper: Paper): CommandOutput {
  const annotations = [...listAnnotations(library, paper.id, ownerId)].sort((a, b) => a.page - b.page);
  const head = `${counted(annotations.length, "annotation")} on ${oneLine(paper.csl.title)}`;
  return { ok: true, text: [head, ...annotations.map((each) => annotationLines(library, each))].join("\n\n") };
}

function claimState(claim: AnyClaim): string {
  switch (claim.state) {
    case "verified":
      return "confirmed by a person";
    case "rejected":
      return `rejected by a person: ${oneLine(claim.rejectionReason)}`;
    case "pending":
      return claim.quoteCheck === undefined || claim.quoteCheck === "matched" ? "waiting for a person to confirm" : `waiting for a person to confirm; quote check: ${claim.quoteCheck}`;
  }
}

function claimsOutput(library: Library, paper: Paper): CommandOutput {
  const claims = listClaims(library, { paperId: paper.id });
  const blocks = claims.map((claim) => `page ${String(claim.page + 1)}, ${claimState(claim)}\n  claim: ${oneLine(claim.text)}\n  quote: ${oneLine(claim.quote.exact)}`);
  return { ok: true, text: [`${counted(claims.length, "claim")} on ${oneLine(paper.csl.title)}`, ...blocks].join("\n\n") };
}

function summaryState(summary: AnyPaperSummary, shownId: string | undefined): string {
  switch (summary.state) {
    case "verified":
      return `${summary.id === shownId ? "confirmed by a person" : "confirmed earlier, replaced by a newer one"}${summary.originalText === undefined ? "" : ", who edited it"}`;
    case "rejected":
      return `rejected by a person: ${oneLine(summary.rejectionReason)}`;
    case "pending":
      return "waiting for a person to confirm";
  }
}

const summaryOrder: Readonly<Record<AnyPaperSummary["state"], number>> = { verified: 1, pending: 2, rejected: 3 };

function summaryOutput(library: Library, paper: Paper): CommandOutput {
  const shownId = currentSummary(library, paper.id)?.id;
  const summaries = listSummaries(library, { paperId: paper.id })
    .reverse()
    .sort((a, b) => (a.id === shownId ? 0 : summaryOrder[a.state]) - (b.id === shownId ? 0 : summaryOrder[b.state]));
  if (summaries.length === 0) {
    return { ok: true, text: "No summary of this paper yet. kowhai-library summarize <paper> asks for one." };
  }
  const head = `${String(summaries.length)} ${summaries.length === 1 ? "summary" : "summaries"} on ${oneLine(paper.csl.title)}`;
  return { ok: true, text: [head, ...summaries.map((summary) => `${summaryState(summary, shownId)}\n  ${oneLine(summary.text)}`)].join("\n\n") };
}

function foundLines(pages: readonly string[], range: PageRange, words: string): CommandOutput {
  const wanted = folded(words).replace(/\s+/gu, " ");
  const lines: string[] = [];
  pages.slice(range.first - 1, range.last).forEach((page, index) => {
    const pageLines = plain(page).split("\n").map(oneLine);
    pageLines.forEach((line, at) => {
      const own = folded(line);
      const joined = `${own} ${folded(pageLines[at + 1] ?? "")}`;
      const start = joined.indexOf(wanted);
      if (start !== -1 && start < Math.max(own.length, 1)) {
        lines.push(`page ${String(range.first + index)}: ${[pageLines[at - 1], line, pageLines[at + 1]].filter((each) => each !== undefined && each !== "").join(" ")}`);
      }
    });
  });
  const shown = lines.slice(0, maxFoundLines);
  const head = `${counted(lines.length, "place")} with "${oneLine(words)}" on pages ${String(range.first)}-${String(range.last)}${lines.length > shown.length ? `, showing the first ${String(shown.length)}` : ""}`;
  return { ok: true, text: [head, ...shown].join("\n\n") };
}

function pageText(pages: readonly string[], range: PageRange, maxCharacters: number): CommandOutput {
  const blocks: string[] = [];
  let used = 0;
  let last = range.first - 1;
  for (const page of pages.slice(range.first - 1, range.last)) {
    const block = `--- page ${String(last + 1)} ---\n${plain(page).trim()}`;
    if (blocks.length > 0 && used + block.length > maxCharacters) {
      break;
    }
    blocks.push(block);
    used += block.length;
    last += 1;
  }
  const more = last < pages.length ? ` For the next ones use --pages ${String(last + 1)}-${String(pages.length)}.` : "";
  return { ok: true, text: [`Pages ${String(range.first)}-${String(last)} of ${String(pages.length)}.${more}`, ...blocks].join("\n\n") };
}

async function textOutput(paper: Paper, command: Extract<ReadCommand, { kind: "text" }>, options: ReadLibraryOptions): Promise<CommandOutput> {
  if (paper.sha256 === undefined) {
    return { ok: false, text: "This paper has no PDF in the library." };
  }
  const bytes = await new LocalPaperFiles(join(options.dataFolder, "papers")).read(paper.sha256);
  if (bytes === undefined) {
    return { ok: false, text: "This paper's PDF is not on this computer yet. Sync Kowhai to download it." };
  }
  const read = await options.readPdf(bytes);
  if (!read.ok) {
    return { ok: false, text: `The PDF could not be read: ${read.message}` };
  }
  const { pages } = read;
  if (pages.every((page) => page.trim() === "")) {
    return { ok: false, text: `The PDF has ${counted(pages.length, "page")} and no text, so it is probably a scan.` };
  }
  const first = command.pages?.first ?? 1;
  if (first > pages.length) {
    return { ok: false, text: `The PDF has only ${counted(pages.length, "page")}.` };
  }
  const range = { first, last: Math.min(command.pages?.last ?? pages.length, pages.length) };
  return command.find === undefined ? pageText(pages, range, options.maxCharacters ?? defaultMaxCharacters) : foundLines(pages, range, command.find);
}

function comparisonsOutput(library: Library): CommandOutput {
  const tables = listComparisons(library);
  if (tables.length === 0) {
    return { ok: true, text: "No comparison tables." };
  }
  const lines = tables.map((table) => {
    const waiting = listComparisonCells(library, { comparisonId: table.id, state: "pending" }).length;
    return `${table.id}  ${oneLine(table.name)}  (${counted(table.paperIds.length, "paper")}, ${counted(table.questions.length, "question")}, ${String(waiting)} answers waiting for a person)`;
  });
  return { ok: true, text: lines.join("\n") };
}

function findComparison(library: Library, wanted: string): Comparison | string {
  const tables = listComparisons(library);
  const named = folded(wanted);
  const exact = tables.filter((table) => table.id === wanted || folded(table.name) === named);
  const found = exact.length > 0 ? exact : wanted.length < shortestIdStart ? [] : tables.filter((table) => table.id.startsWith(wanted));
  const [first, ...others] = found;
  if (first === undefined) {
    return `No comparison table ${wanted}. \`comparisons\` lists them.`;
  }
  return others.length === 0 ? first : `${wanted} fits ${String(found.length)} comparison tables. Give its id.`;
}

function comparisonOutput(library: Library, table: Comparison): CommandOutput {
  const head = `${oneLine(table.name)}: ${counted(table.paperIds.length, "paper")}, ${counted(table.questions.length, "question")}`;
  const questions = table.questions.map((question, index) => `Q${String(index + 1)}. ${oneLine(question.text)}`);
  const rows = table.paperIds.map((paperId) => {
    const paper = getPaper(library, paperId);
    const title = paper === undefined ? "a paper no longer in the library" : oneLine(paper.csl.title);
    const cells = table.questions.map((question, index) => {
      const answer = comparisonAnswer(library, table.id, paperId, question.id);
      const waiting = listComparisonCells(library, { comparisonId: table.id, paperId, questionId: question.id, state: "pending" });
      const shown = answer === undefined ? "no confirmed answer" : `${oneLine(answer.text)} (page ${String(answer.page + 1)}, confirmed by a person)`;
      const pending = waiting.map((cell) => `\n    waiting for a person: ${oneLine(cell.text)} (page ${String(cell.page + 1)}, quote: ${oneLine(cell.quote.exact)})`).join("");
      return `  Q${String(index + 1)}: ${shown}${pending}`;
    });
    const pdf = paper?.sha256 === undefined ? " (no PDF, so AI cannot fill it)" : "";
    return [`${paperId}  ${title}${pdf}`, ...cells].join("\n");
  });
  return { ok: true, text: [head, ...questions, "", ...rows].join("\n") };
}

export async function readLibrary(command: ReadCommand, options: ReadLibraryOptions): Promise<CommandOutput> {
  const library = await openSaved(options.dataFolder);
  if (typeof library === "string") {
    return { ok: false, text: library };
  }
  if (command.kind === "papers") {
    return papersOutput(library, command);
  }
  if (command.kind === "folders") {
    return foldersOutput(library);
  }
  if (command.kind === "comparisons") {
    return comparisonsOutput(library);
  }
  if (command.kind === "comparison") {
    const table = findComparison(library, command.table);
    return typeof table === "string" ? { ok: false, text: table } : comparisonOutput(library, table);
  }
  const paper = findPaper(library, command.paper);
  if (typeof paper === "string") {
    return { ok: false, text: paper };
  }
  switch (command.kind) {
    case "paper":
      return paperOutput(library, paper);
    case "annotations":
      return annotationsOutput(library, paper);
    case "claims":
      return claimsOutput(library, paper);
    case "summary":
      return summaryOutput(library, paper);
    case "note": {
      const note = noteText(library, paper);
      return { ok: true, text: note === "" ? "No note on this paper." : note };
    }
    case "text":
      return textOutput(paper, command, options);
  }
}
