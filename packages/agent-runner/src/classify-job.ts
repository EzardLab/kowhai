import {
  finishJob,
  getPaper,
  listCollectionSuggestions,
  listPaperCollections,
  listPapers,
  proposeCollectionSuggestions,
  startJob,
  type CollectionSuggestion,
  type Job,
  type JobEnd,
  type Library,
  type Paper,
  type PaperCollection,
  type ProposedSuggestion,
  type SuggestionSkipReason,
} from "@kowhai/core";
import { z } from "zod";
import type { RawSuggestion } from "./boundaries/classify-output";
import { classifyPapers, type ClassifyError, type ClassifyFolder, type ClassifyOptions, type ClassifyPaper, type ClassifyResult } from "./classify";

export const defaultBatchSize = 25;
export const maxBatchSize = 50;

export type ClassifySkipReason = SuggestionSkipReason | "unknown-paper" | "unknown-folder" | "new-folder-not-allowed";

export type ClassifyOutcome =
  | { readonly kind: "proposed"; readonly suggestion: CollectionSuggestion<"pending"> }
  | { readonly kind: "skipped"; readonly reason: ClassifySkipReason }
  | { readonly kind: "no-suggestion" };

export interface ClassifyReport {
  readonly paperId: string;
  readonly outcome: ClassifyOutcome;
}

export interface ClassifyJobInput extends Omit<ClassifyOptions, "papers" | "folders" | "allowNewFolders" | "newFolderNames"> {
  readonly paperIds: readonly string[];
  readonly requestedBy: string;
  readonly allowNewFolders?: boolean;
  readonly batchSize?: number;
  readonly classify?: (options: ClassifyOptions) => Promise<ClassifyResult>;
}

export type ClassifyJobError = ClassifyError | { readonly kind: "library"; readonly code: string; readonly message: string };

export interface ClassifyJobResult {
  readonly ok: boolean;
  readonly job: Job | undefined;
  readonly papers: readonly ClassifyReport[];
  readonly unreadable: number;
  readonly error: ClassifyJobError | undefined;
}

const nameSchema = z.object({ literal: z.string().optional(), given: z.string().optional(), family: z.string().optional() });
const issuedSchema = z.object({ "date-parts": z.array(z.array(z.unknown())).min(1) });

function cslText(paper: Paper, field: string): string | undefined {
  const value = paper.csl[field];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function cslAuthors(paper: Paper): string[] {
  const authors = paper.csl["author"];
  if (!Array.isArray(authors)) {
    return [];
  }
  return authors.flatMap((author) => {
    const name = nameSchema.safeParse(author);
    if (!name.success) {
      return [];
    }
    const text = name.data.literal ?? [name.data.given, name.data.family].filter((part) => part !== undefined && part !== "").join(" ");
    return text === "" ? [] : [text];
  });
}

function cslYear(paper: Paper): number | undefined {
  const issued = issuedSchema.safeParse(paper.csl["issued"]);
  const year = issued.success ? issued.data["date-parts"][0]?.[0] : undefined;
  return typeof year === "number" && Number.isInteger(year) ? year : undefined;
}

function cslKeywords(paper: Paper): string[] {
  const keyword = cslText(paper, "keyword");
  return keyword === undefined ? [] : keyword.split(/[,;，、]/u).map((word) => word.trim()).filter((word) => word !== "");
}

export function classifyPaperFor(paper: Paper, label: string): ClassifyPaper {
  const year = cslYear(paper);
  const abstract = cslText(paper, "abstract");
  return {
    label,
    title: paper.csl.title,
    authors: cslAuthors(paper),
    keywords: cslKeywords(paper),
    ...(year === undefined ? {} : { year }),
    ...(abstract === undefined ? {} : { abstract }),
  };
}

export function folderPaths(collections: readonly PaperCollection[]): Map<string, string> {
  const byId = new Map(collections.map((collection) => [collection.id, collection]));
  const paths = new Map<string, string>();
  const pathOf = (collection: PaperCollection, seen: ReadonlySet<string>): string => {
    const known = paths.get(collection.id);
    if (known !== undefined) {
      return known;
    }
    const parent = collection.parentId === undefined ? undefined : byId.get(collection.parentId);
    const path = parent === undefined || seen.has(parent.id) ? collection.name : `${pathOf(parent, new Set([...seen, collection.id]))} / ${collection.name}`;
    paths.set(collection.id, path);
    return path;
  };
  for (const collection of collections) {
    pathOf(collection, new Set([collection.id]));
  }
  return paths;
}

export function unfiledPaperIds(library: Library): string[] {
  const filed = new Set(listPaperCollections(library).flatMap((collection) => collection.paperIds));
  const waiting = new Set(listCollectionSuggestions(library, { state: "pending" }).map((suggestion) => suggestion.paperId));
  return listPapers(library)
    .map((paper) => paper.id)
    .filter((id) => !filed.has(id) && !waiting.has(id));
}

function clampBatch(value: number | undefined): number {
  if (value === undefined || !Number.isInteger(value)) {
    return defaultBatchSize;
  }
  return Math.min(Math.max(value, 1), maxBatchSize);
}

function batches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    out.push(items.slice(start, start + size));
  }
  return out;
}

function endFor(error: ClassifyError): JobEnd {
  if (error.kind === "cancelled") {
    return { outcome: "cancelled" };
  }
  const message = "message" in error ? `${error.kind}: ${error.message}` : error.kind;
  return { outcome: "failed", summary: message.slice(0, 500), ...("sessionId" in error ? { sessionId: error.sessionId } : {}) };
}

export function classifySummary(reports: readonly ClassifyReport[]): string {
  const count = (kind: ClassifyOutcome["kind"]): number => reports.filter((report) => report.outcome.kind === kind).length;
  return `${String(reports.length)} papers, ${String(count("proposed"))} suggested, ${String(count("skipped"))} skipped, ${String(count("no-suggestion"))} left out`;
}

type Mapped = { readonly ok: true; readonly paperId: string; readonly proposal: ProposedSuggestion } | { readonly ok: false; readonly paperId: string | undefined; readonly reason: ClassifySkipReason };

function mapSuggestion(raw: RawSuggestion, papers: ReadonlyMap<string, string>, folders: ReadonlyMap<string, string>, allowNewFolders: boolean): Mapped {
  const paperId = papers.get(raw.paper.toUpperCase());
  if (paperId === undefined) {
    return { ok: false, paperId: undefined, reason: "unknown-paper" };
  }
  if (raw.folder !== undefined) {
    const collectionId = folders.get(raw.folder.toUpperCase());
    return collectionId === undefined ? { ok: false, paperId, reason: "unknown-folder" } : { ok: true, paperId, proposal: { paperId, target: { kind: "existing", collectionId }, reason: raw.reason } };
  }
  if (raw.newFolder === undefined || !allowNewFolders) {
    return { ok: false, paperId, reason: "new-folder-not-allowed" };
  }
  const parent = raw.newFolder.parent;
  const parentId = parent === undefined ? undefined : folders.get(parent.toUpperCase());
  if (parent !== undefined && parentId === undefined) {
    return { ok: false, paperId, reason: "unknown-folder" };
  }
  return { ok: true, paperId, proposal: { paperId, target: { kind: "new", name: raw.newFolder.name, ...(parentId === undefined ? {} : { parentId }) }, reason: raw.reason } };
}

export async function runClassifyJob(library: Library, input: ClassifyJobInput): Promise<ClassifyJobResult> {
  const { paperIds, requestedBy, allowNewFolders = false, batchSize, classify = classifyPapers, onEvent, ...options } = input;
  const unique = [...new Set(paperIds)];
  if (unique.length === 0) {
    return { ok: false, job: undefined, papers: [], unreadable: 0, error: { kind: "no-papers" } };
  }
  const started = startJob(library, requestedBy, { kind: "classify", paperIds: unique });
  if (!started.ok) {
    return { ok: false, job: undefined, papers: [], unreadable: 0, error: { kind: "library", code: started.error, message: started.message } };
  }
  const jobId = started.value.id;
  const collections = listPaperCollections(library);
  const paths = folderPaths(collections);
  const folderLabels = new Map<string, string>();
  const folders: ClassifyFolder[] = collections.map((collection, index) => {
    const label = `F${String(index + 1)}`;
    folderLabels.set(label, collection.id);
    return { label, path: paths.get(collection.id) ?? collection.name };
  });
  const reports = new Map<string, ClassifyReport>();
  const newFolderNames: string[] = [];
  let unreadable = 0;
  let model: string | undefined;
  let sessionId: string | undefined;
  const modelFields = (): { model?: string; sessionId?: string } => ({ ...(model === undefined ? {} : { model }), ...(sessionId === undefined ? {} : { sessionId }) });
  const finish = (end: JobEnd, error: ClassifyJobError | undefined): ClassifyJobResult => {
    const papers = unique.map((paperId): ClassifyReport => reports.get(paperId) ?? { paperId, outcome: { kind: "no-suggestion" } });
    const summary = end.summary ?? classifySummary(papers);
    const ended = finishJob(library, jobId, { ...end, summary, ...modelFields() });
    return { ok: error === undefined, job: ended.ok ? ended.value : started.value, papers, unreadable, error };
  };
  for (const batch of batches(unique, clampBatch(batchSize))) {
    if (options.signal?.aborted === true) {
      return finish({ outcome: "cancelled" }, { kind: "cancelled" });
    }
    const paperLabels = new Map<string, string>();
    const batchPapers = batch.flatMap((paperId, index) => {
      const paper = getPaper(library, paperId);
      if (paper === undefined) {
        reports.set(paperId, { paperId, outcome: { kind: "skipped", reason: "paper-not-found" } });
        return [];
      }
      const label = `P${String(index + 1)}`;
      paperLabels.set(label, paperId);
      return [classifyPaperFor(paper, label)];
    });
    if (batchPapers.length === 0) {
      continue;
    }
    const result = await classify({
      ...options,
      papers: batchPapers,
      folders,
      allowNewFolders,
      newFolderNames: [...newFolderNames],
      onEvent: (event) => {
        if (event.kind === "init") {
          model = event.model;
        }
        onEvent?.(event);
      },
    });
    if (!result.ok) {
      return finish(endFor(result.error), result.error);
    }
    sessionId = result.run.sessionId;
    unreadable += result.unreadable;
    const toPropose: ProposedSuggestion[] = [];
    for (const raw of result.suggestions) {
      const mapped = mapSuggestion(raw, paperLabels, folderLabels, allowNewFolders);
      if (!mapped.ok) {
        if (mapped.paperId === undefined) {
          unreadable += 1;
        } else if (!reports.has(mapped.paperId)) {
          reports.set(mapped.paperId, { paperId: mapped.paperId, outcome: { kind: "skipped", reason: mapped.reason } });
        }
        continue;
      }
      toPropose.push(mapped.proposal);
    }
    const proposed = proposeCollectionSuggestions(library, jobId, toPropose);
    if (!proposed.ok) {
      const error: ClassifyJobError = { kind: "library", code: proposed.error, message: proposed.message };
      return finish({ outcome: "failed", summary: proposed.message.slice(0, 500) }, error);
    }
    for (const suggestion of proposed.value.proposed) {
      if (suggestion.paperId !== undefined) {
        reports.set(suggestion.paperId, { paperId: suggestion.paperId, outcome: { kind: "proposed", suggestion } });
      }
      if (suggestion.target.kind === "new" && !newFolderNames.includes(suggestion.target.name)) {
        newFolderNames.push(suggestion.target.name);
      }
    }
    for (const skipped of proposed.value.skipped) {
      const { paperId } = skipped.suggestion;
      if (paperId !== undefined && !reports.has(paperId)) {
        reports.set(paperId, { paperId, outcome: { kind: "skipped", reason: skipped.reason } });
      }
    }
  }
  return finish({ outcome: "succeeded" }, undefined);
}
