import { basename, dirname, isAbsolute } from "node:path";
import { sha256Of } from "@kowhai/sync";
import {
  addImportedPapers,
  addImportedPdf,
  attachFileToPaper,
  attachImportedFile,
  fileAttachRefusal,
  importedFileRefusal,
  importedPdfRefusal,
  fileImportedCollections,
  findIdentifiers,
  identifyPdf,
  pagesSearched,
  parseZoteroExport,
  pdfPaperWithGuessedTitle,
  type ExportResult,
  type FileAttachOutcome,
  type ImportOutcome,
  type ImportedPaper,
  type ImportProblem,
  type MetadataLookup,
  type PageTextReader,
  type PdfTitleReader,
  type PdfTitleSource,
} from "@kowhai/importer";
import {
  importChannels,
  parseAttachPdfInput,
  parseExportFileInput,
  parsePdfInput,
  type AttachPdfInput,
  type AttachPdfResult,
  type ImportExportFileInput,
  type ImportPdfInput,
  type ImportReport,
} from "../shared/import-api";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";
import { isExportFile, readExportFile, type ExportFileRead } from "./zotero-files";

export type ExportFileReader = (folder: string, path: string) => Promise<ExportFileRead>;

interface Labelled {
  readonly csl: { readonly title: string };
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
}

export function paperLabel(paper: Labelled): string {
  const title = paper.csl.title.trim();
  if (title !== "") {
    return title;
  }
  return paper.doi ?? (paper.arxivId === undefined ? "（沒有標題）" : `arXiv:${paper.arxivId}`);
}

function report(outcome: ImportOutcome, problems: readonly ImportProblem[]): ImportReport {
  return {
    added: outcome.added.map(paperLabel),
    repeated: outcome.duplicates.map((duplicate) => paperLabel(duplicate.paper)),
    problems: [...problems, ...outcome.failed.map((failure) => ({ where: paperLabel(failure.paper), message: failure.message }))],
  };
}

type ParsedExport = Extract<ExportResult, { ok: true }>;

interface FilesOutcome {
  readonly added: number;
  readonly missing: number;
  readonly problems: readonly ImportProblem[];
}

const noExportFolderMessage = "PDF 沒有一起匯入：讀不到這個檔案所在的資料夾，請從 Zotero 匯出的資料夾選 .rdf 檔";
const noFilesMessage = "這個匯出沒有附 PDF。要一起匯入 PDF，請在 Zotero 匯出時勾「匯出檔案」，再選匯出資料夾裡的 .rdf 檔";

async function exportFolder(input: ImportExportFileInput): Promise<string | undefined> {
  const path = input.path;
  if (path === undefined || !isAbsolute(path) || !path.toLowerCase().endsWith(".rdf") || basename(path) !== input.fileName) {
    return undefined;
  }
  return (await isExportFile(path, input.text)) ? dirname(path) : undefined;
}

async function attachExportFiles(
  host: LibraryHost,
  parsed: ParsedExport,
  input: ImportExportFileInput,
  folder: string | undefined,
  read: ExportFileReader,
): Promise<FilesOutcome | undefined> {
  if (parsed.attachments.length === 0) {
    return undefined;
  }
  if (folder === undefined) {
    return { added: 0, missing: 0, problems: [{ where: input.fileName, message: noExportFolderMessage }] };
  }
  let added = 0;
  const missing: ImportProblem[] = [];
  const problems: ImportProblem[] = [];
  for (const attachment of parsed.attachments) {
    const paper = parsed.papers[attachment.paperIndex];
    if (paper === undefined) {
      continue;
    }
    let bytes: Uint8Array | undefined;
    for (const path of attachment.paths) {
      const found = await read(folder, path);
      if (found.ok) {
        bytes = found.bytes;
        break;
      }
    }
    if (bytes === undefined) {
      missing.push({ where: paperLabel(paper), message: `匯出資料夾裡找不到它的 PDF（${attachment.paths.join("、")}）` });
      continue;
    }
    const sha256 = sha256Of(bytes);
    const refused = importedFileRefusal(host.library, paper, sha256);
    if (refused === undefined || refused.kind === "already-attached") {
      await host.savePaperFile(bytes);
    }
    const outcome = refused ?? attachImportedFile(host.library, paper, { sha256 });
    switch (outcome.kind) {
      case "attached":
        added += 1;
        break;
      case "already-attached":
        break;
      case "has-other-file":
        problems.push({ where: paperLabel(outcome.paper), message: "書庫裡這篇已經有另一個 PDF，沒有換掉它" });
        break;
      case "file-on-other-paper":
        problems.push({ where: paperLabel(paper), message: `這個 PDF 已經是「${paperLabel(outcome.paper)}」的，沒有再放一次` });
        break;
      case "not-in-library":
        break;
      case "failed":
        problems.push({ where: paperLabel(paper), message: outcome.message });
        break;
    }
  }
  const foundNone = added === 0 && missing.length === parsed.attachments.length;
  return {
    added,
    missing: missing.length,
    problems: foundNone ? [{ where: input.fileName, message: noFilesMessage }, ...problems] : [...missing, ...problems],
  };
}

export async function importExportFile(
  host: LibraryHost,
  input: ImportExportFileInput,
  read: ExportFileReader = readExportFile,
): Promise<ImportReport> {
  const parsed = parseZoteroExport(input.text, input.fileName);
  if (!parsed.ok) {
    return { added: [], repeated: [], problems: [{ where: input.fileName, message: parsed.message }] };
  }
  const memberId = host.owner().id;
  const imported = report(addImportedPapers(host.library, memberId, parsed.papers), parsed.problems);
  const filed = parsed.collections.length === 0 ? undefined : fileImportedCollections(host.library, memberId, parsed.papers, parsed.collections);
  const folder = parsed.attachments.length === 0 ? undefined : await exportFolder(input);
  const files = await attachExportFiles(host, parsed, input, folder, read);
  return {
    ...imported,
    problems: [...imported.problems, ...(filed?.problems ?? []), ...(files?.problems ?? [])],
    ...(filed === undefined ? {} : { folders: filed.folders.map((folder) => `${folder.path.join(" / ")}（${String(folder.papers)} 篇）`) }),
    ...(files === undefined || folder === undefined ? {} : { pdfs: { added: files.added, missing: files.missing } }),
  };
}

export async function importIdentifiers(host: LibraryHost, lookup: MetadataLookup, text: string): Promise<ImportReport> {
  const identifiers = findIdentifiers(text);
  if (identifiers.length === 0) {
    return { added: [], repeated: [], problems: [{ where: text.trim(), message: "找不到 DOI 或 arXiv 編號" }] };
  }
  const results = await Promise.all(
    identifiers.map((identifier) => (identifier.kind === "doi" ? lookup.byDoi(identifier.doi) : lookup.byArxivId(identifier.arxivId))),
  );
  const papers: ImportedPaper[] = [];
  const problems: ImportProblem[] = [];
  results.forEach((result, index) => {
    const identifier = identifiers[index];
    if (result.ok) {
      papers.push(result.paper);
    } else if (identifier !== undefined) {
      problems.push({ where: identifier.kind === "doi" ? identifier.doi : `arXiv:${identifier.arxivId}`, message: result.message });
    }
  });
  return report(addImportedPapers(host.library, host.owner().id, papers), problems);
}

const unreadablePrefix = /^Could not read the PDF: /u;

const nothing = { added: [], repeated: [], problems: [] } as const;

function problem(where: string, message: string): ImportReport {
  return { ...nothing, problems: [{ where, message }] };
}

export async function importPdf(
  host: LibraryHost,
  readPages: PageTextReader,
  readTitles: PdfTitleReader,
  lookup: MetadataLookup,
  input: ImportPdfInput,
): Promise<ImportReport> {
  const found = await identifyPdf(input.bytes, readPages, lookup);
  if (!found.ok) {
    if (found.reason === "unreadable") {
      return problem(input.fileName, `無法讀取這個 PDF：${found.message.replace(unreadablePrefix, "")}`);
    }
    if (input.orFileName !== true) {
      if (found.reason === "no-identifier") {
        return problem(input.fileName, `前 ${String(pagesSearched)} 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI`);
      }
      return problem(input.fileName, `查不到它的資料（${found.message}），請在下方貼上它的 DOI`);
    }
  }
  const by = host.owner().id;
  const { paper, titleFrom }: { readonly paper: ImportedPaper; readonly titleFrom?: PdfTitleSource } = found.ok
    ? { paper: found.paper }
    : pdfPaperWithGuessedTitle(host.library, by, input.fileName, await readTitles(input.bytes), found.file.sha256);
  const refused = importedPdfRefusal(host.library, by, paper, found.file.sha256);
  if (refused === undefined || refused.kind === "already-in-library") {
    await host.savePaperFile(input.bytes);
  }
  const outcome = refused ?? addImportedPdf(host.library, by, paper, found.file);
  switch (outcome.kind) {
    case "added":
    case "attached":
      return {
        ...nothing,
        added: [paperLabel(outcome.paper)],
        paperIds: [outcome.paper.id],
        ...(titleFrom === undefined || outcome.kind === "attached" ? {} : { titleGuessedFrom: titleFrom }),
      };
    case "already-in-library":
      return { ...nothing, repeated: [paperLabel(outcome.paper)], paperIds: [outcome.paper.id] };
    case "has-other-file":
      return problem(paperLabel(outcome.paper), "書庫裡這篇已經有另一個 PDF，沒有換掉它");
    case "failed":
      return problem(input.fileName, outcome.message);
  }
}

function readFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `無法讀取這個 PDF：${message.replace(unreadablePrefix, "")}`;
}

export type PageCounter = (bytes: Uint8Array) => Promise<number | undefined>;

export async function attachPdf(host: LibraryHost, countPages: PageCounter, input: AttachPdfInput): Promise<AttachPdfResult> {
  let pageCount: number | undefined;
  try {
    pageCount = await countPages(input.bytes);
  } catch (error) {
    return { ok: false, message: readFailure(error) };
  }
  const sha256 = sha256Of(input.bytes);
  const refused = fileAttachRefusal(host.library, input.paperId, sha256);
  if (refused !== undefined && refused.kind !== "already-attached") {
    return attachResult(refused);
  }
  await host.savePaperFile(input.bytes);
  return attachResult(attachFileToPaper(host.library, input.paperId, pageCount === undefined ? { sha256 } : { sha256, pageCount }));
}

function attachResult(outcome: FileAttachOutcome): AttachPdfResult {
  switch (outcome.kind) {
    case "attached":
    case "already-attached":
      return { ok: true };
    case "has-other-file":
      return { ok: false, message: "這篇已經有另一個 PDF，沒有換掉它" };
    case "file-on-other-paper":
      return { ok: false, message: `這個 PDF 已經是「${paperLabel(outcome.paper)}」的，沒有再放一次` };
    case "not-in-library":
      return { ok: false, message: "書庫裡找不到這篇論文" };
    case "failed":
      return { ok: false, message: outcome.message };
  }
}

export function attachPdfCall(countPages: PageCounter): LibraryCall<AttachPdfInput, AttachPdfResult> {
  return {
    channel: importChannels.attachPdf,
    parse: parseAttachPdfInput,
    run: (host, input) => attachPdf(host, countPages, input),
  };
}

export const importExportFileCall: LibraryCall<ImportExportFileInput, ImportReport> = {
  channel: importChannels.exportFile,
  parse: parseExportFileInput,
  run: (host, input) => importExportFile(host, input),
};

export function importIdentifiersCall(lookup: MetadataLookup): LibraryCall<string, ImportReport> {
  return {
    channel: importChannels.identifiers,
    parse: (input) => (typeof input === "string" ? input : undefined),
    run: (host, text) => importIdentifiers(host, lookup, text),
  };
}

export function importPdfCall(readPages: PageTextReader, readTitles: PdfTitleReader, lookup: MetadataLookup): LibraryCall<ImportPdfInput, ImportReport> {
  return {
    channel: importChannels.pdf,
    parse: parsePdfInput,
    run: (host, input) => importPdf(host, readPages, readTitles, lookup, input),
  };
}
