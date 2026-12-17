import {
  addImportedPapers,
  addImportedPdf,
  fileImportedCollections,
  findIdentifiers,
  identifyPdf,
  pagesSearched,
  parseZoteroExport,
  type ImportOutcome,
  type ImportedPaper,
  type ImportProblem,
  type MetadataLookup,
  type PageTextReader,
} from "@kowhai/importer";
import {
  importChannels,
  parseExportFileInput,
  parsePdfInput,
  type ImportExportFileInput,
  type ImportPdfInput,
  type ImportReport,
} from "../shared/import-api";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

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

export function importExportFile(host: LibraryHost, input: ImportExportFileInput): ImportReport {
  const parsed = parseZoteroExport(input.text, input.fileName);
  if (!parsed.ok) {
    return { added: [], repeated: [], problems: [{ where: input.fileName, message: parsed.message }] };
  }
  const memberId = host.owner().id;
  const imported = report(addImportedPapers(host.library, memberId, parsed.papers), parsed.problems);
  if (parsed.collections.length === 0) {
    return imported;
  }
  const filed = fileImportedCollections(host.library, memberId, parsed.papers, parsed.collections);
  return {
    ...imported,
    problems: [...imported.problems, ...filed.problems],
    folders: filed.folders.map((folder) => `${folder.path.join(" / ")}（${String(folder.papers)} 篇）`),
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
  lookup: MetadataLookup,
  input: ImportPdfInput,
): Promise<ImportReport> {
  const found = await identifyPdf(input.bytes, readPages, lookup);
  if (!found.ok) {
    if (found.reason === "unreadable") {
      return problem(input.fileName, `無法讀取這個 PDF：${found.message.replace(unreadablePrefix, "")}`);
    }
    if (found.reason === "no-identifier") {
      return problem(input.fileName, `前 ${String(pagesSearched)} 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI`);
    }
    return problem(input.fileName, `查不到它的資料（${found.message}），請在下方貼上它的 DOI`);
  }
  const outcome = addImportedPdf(host.library, host.owner().id, found.paper, found.file);
  switch (outcome.kind) {
    case "added":
    case "attached":
      await host.savePaperFile(input.bytes);
      return { ...nothing, added: [paperLabel(outcome.paper)] };
    case "already-in-library":
      await host.savePaperFile(input.bytes);
      return { ...nothing, repeated: [paperLabel(outcome.paper)] };
    case "has-other-file":
      return problem(paperLabel(outcome.paper), "書庫裡這篇已經有另一個 PDF，沒有換掉它");
    case "failed":
      return problem(input.fileName, outcome.message);
  }
}

export const importExportFileCall: LibraryCall<ImportExportFileInput, ImportReport> = {
  channel: importChannels.exportFile,
  parse: parseExportFileInput,
  run: importExportFile,
};

export function importIdentifiersCall(lookup: MetadataLookup): LibraryCall<string, ImportReport> {
  return {
    channel: importChannels.identifiers,
    parse: (input) => (typeof input === "string" ? input : undefined),
    run: (host, text) => importIdentifiers(host, lookup, text),
  };
}

export function importPdfCall(readPages: PageTextReader, lookup: MetadataLookup): LibraryCall<ImportPdfInput, ImportReport> {
  return {
    channel: importChannels.pdf,
    parse: parsePdfInput,
    run: (host, input) => importPdf(host, readPages, lookup, input),
  };
}
