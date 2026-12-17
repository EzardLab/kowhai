import {
  addImportedPapers,
  findIdentifiers,
  parseZoteroExport,
  type ImportOutcome,
  type ImportedPaper,
  type ImportProblem,
  type MetadataLookup,
} from "@kowhai/importer";
import { importChannels, parseExportFileInput, type ImportExportFileInput, type ImportReport } from "../shared/import-api";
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
  return report(addImportedPapers(host.library, host.owner().id, parsed.papers), parsed.problems);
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
