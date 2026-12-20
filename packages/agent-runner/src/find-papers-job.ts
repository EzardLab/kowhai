import {
  finishJob,
  listPaperCandidates,
  listPapers,
  proposePapers,
  startJob,
  type Job,
  type JobEnd,
  type Library,
  type NewPaper,
  type PaperCandidate,
  type ProposedPaper,
} from "@kowhai/core";
import type { FoundPaper } from "./boundaries/papers-output";
import { cleanTopic, findPapers, type FindPapersError, type FindPapersOptions, type FindPapersResult } from "./find-papers";

export type LookedUpPaper = Pick<NewPaper, "csl" | "doi" | "arxivId">;

export type PaperLookupResult = { readonly ok: true; readonly paper: LookedUpPaper } | { readonly ok: false; readonly error: string; readonly message: string };

export interface PaperLookup {
  byDoi(doi: string): Promise<PaperLookupResult>;
  byArxivId(arxivId: string): Promise<PaperLookupResult>;
}

export type FoundPaperOutcome =
  | { readonly kind: "proposed"; readonly candidate: PaperCandidate<"pending"> }
  | { readonly kind: "in-library"; readonly paperId: string }
  | { readonly kind: "already-pending"; readonly candidateId: string }
  | { readonly kind: "duplicate" }
  | { readonly kind: "not-resolved"; readonly message: string };

export interface FoundPaperReport {
  readonly found: FoundPaper;
  readonly outcome: FoundPaperOutcome;
}

export interface FindPapersJobInput extends Omit<FindPapersOptions, "topic"> {
  readonly topic: string;
  readonly paperIds?: readonly string[];
  readonly requestedBy: string;
  readonly lookup: PaperLookup;
  readonly find?: (options: FindPapersOptions) => Promise<FindPapersResult>;
  readonly onJobStarted?: (jobId: string) => void;
}

export type FindPapersJobError = FindPapersError | { readonly kind: "library"; readonly code: string; readonly message: string };

export type FindPapersJobResult =
  | { readonly ok: true; readonly job: Job; readonly papers: readonly FoundPaperReport[] }
  | { readonly ok: false; readonly job: Job | undefined; readonly error: FindPapersJobError };

type Resolved = { readonly ok: true; readonly paper: LookedUpPaper } | { readonly ok: false; readonly message: string };

function doiKey(doi: string): string {
  return `doi:${doi.trim().toLowerCase()}`;
}

function arxivKey(arxivId: string): string {
  return `arxiv:${arxivId.trim().toLowerCase().replace(/v\d+$/u, "")}`;
}

export function paperKeys(paper: { readonly doi?: string | undefined; readonly arxivId?: string | undefined }): string[] {
  return [...(paper.doi === undefined ? [] : [doiKey(paper.doi)]), ...(paper.arxivId === undefined ? [] : [arxivKey(paper.arxivId)])];
}

async function resolve(lookup: PaperLookup, found: FoundPaper): Promise<Resolved> {
  const messages: string[] = [];
  if (found.doi !== undefined) {
    const byDoi = await lookup.byDoi(found.doi);
    if (byDoi.ok) {
      return byDoi;
    }
    messages.push(byDoi.message);
  }
  if (found.arxivId !== undefined) {
    const byArxiv = await lookup.byArxivId(found.arxivId);
    if (byArxiv.ok) {
      return byArxiv;
    }
    messages.push(byArxiv.message);
  }
  return { ok: false, message: messages.length === 0 ? "The agent gave no DOI or arXiv id" : messages.join("; ") };
}

export function findPapersSummary(reports: readonly FoundPaperReport[]): string {
  const count = (kind: FoundPaperOutcome["kind"]): number => reports.filter((report) => report.outcome.kind === kind).length;
  const known = count("in-library") + count("already-pending") + count("duplicate");
  return `${String(reports.length)} found, ${String(count("proposed"))} proposed, ${String(known)} already known, ${String(count("not-resolved"))} could not be looked up`;
}

function libraryError(error: { readonly error: string; readonly message: string }): FindPapersJobError {
  return { kind: "library", code: error.error, message: error.message };
}

function endFor(error: FindPapersError): JobEnd {
  if (error.kind === "cancelled") {
    return { outcome: "cancelled" };
  }
  const message = "message" in error ? `${error.kind}: ${error.message}` : error.kind;
  return { outcome: "failed", summary: message.slice(0, 500), ...("sessionId" in error ? { sessionId: error.sessionId } : {}) };
}

function knownKeys(library: Library): { readonly papers: Map<string, string>; readonly pending: Map<string, string> } {
  const papers = new Map<string, string>();
  for (const paper of listPapers(library)) {
    for (const key of paperKeys(paper)) {
      papers.set(key, paper.id);
    }
  }
  const pending = new Map<string, string>();
  for (const candidate of listPaperCandidates(library, { state: "pending" })) {
    for (const key of paperKeys(candidate)) {
      pending.set(key, candidate.id);
    }
  }
  return { papers, pending };
}

async function sortFound(library: Library, lookup: PaperLookup, found: readonly FoundPaper[], signal: AbortSignal | undefined): Promise<{ reports: (FoundPaperReport | { found: FoundPaper; propose: ProposedPaper })[]; cancelled: boolean }> {
  const known = knownKeys(library);
  const seen = new Set<string>();
  const kept = new Set<string>();
  const reports: (FoundPaperReport | { found: FoundPaper; propose: ProposedPaper })[] = [];
  for (const paper of found) {
    if (signal?.aborted === true) {
      return { reports, cancelled: true };
    }
    if (paperKeys(paper).some((key) => seen.has(key))) {
      reports.push({ found: paper, outcome: { kind: "duplicate" } });
      continue;
    }
    paperKeys(paper).forEach((key) => seen.add(key));
    const resolved = await resolve(lookup, paper);
    if (!resolved.ok) {
      reports.push({ found: paper, outcome: { kind: "not-resolved", message: resolved.message } });
      continue;
    }
    const keys = paperKeys(resolved.paper);
    const inLibrary = keys.map((key) => known.papers.get(key)).find((id) => id !== undefined);
    if (inLibrary !== undefined) {
      reports.push({ found: paper, outcome: { kind: "in-library", paperId: inLibrary } });
      continue;
    }
    const pending = keys.map((key) => known.pending.get(key)).find((id) => id !== undefined);
    if (pending !== undefined) {
      reports.push({ found: paper, outcome: { kind: "already-pending", candidateId: pending } });
      continue;
    }
    if (keys.some((key) => kept.has(key))) {
      reports.push({ found: paper, outcome: { kind: "duplicate" } });
      continue;
    }
    keys.forEach((key) => kept.add(key));
    const { csl, doi, arxivId } = resolved.paper;
    reports.push({ found: paper, propose: { csl, reason: paper.reason, ...(doi === undefined ? {} : { doi }), ...(arxivId === undefined ? {} : { arxivId }) } });
  }
  return { reports, cancelled: false };
}

export async function runFindPapersJob(library: Library, input: FindPapersJobInput): Promise<FindPapersJobResult> {
  const { requestedBy, lookup, find = findPapers, onEvent, onJobStarted, paperIds = [], ...options } = input;
  const started = startJob(library, requestedBy, { kind: "find-papers", paperIds, topic: cleanTopic(options.topic) });
  if (!started.ok) {
    return { ok: false, job: undefined, error: libraryError(started) };
  }
  const jobId = started.value.id;
  onJobStarted?.(jobId);
  let model: string | undefined;
  const result = await find({
    ...options,
    onEvent: (event) => {
      if (event.kind === "init") {
        model = event.model;
      }
      onEvent?.(event);
    },
  });
  const modelField = model === undefined ? {} : { model };
  if (!result.ok) {
    const ended = finishJob(library, jobId, { ...endFor(result.error), ...modelField });
    return { ok: false, job: ended.ok ? ended.value : started.value, error: result.error };
  }
  const sessionId = result.run.sessionId;
  const sorted = await sortFound(library, lookup, result.papers, options.signal);
  if (sorted.cancelled) {
    const ended = finishJob(library, jobId, { outcome: "cancelled", sessionId, ...modelField });
    return { ok: false, job: ended.ok ? ended.value : started.value, error: { kind: "cancelled" } };
  }
  const toPropose = sorted.reports.flatMap((report) => ("propose" in report ? [report.propose] : []));
  const proposed = proposePapers(library, jobId, toPropose);
  if (!proposed.ok) {
    const ended = finishJob(library, jobId, { outcome: "failed", summary: proposed.message.slice(0, 500), sessionId, ...modelField });
    return { ok: false, job: ended.ok ? ended.value : started.value, error: libraryError(proposed) };
  }
  const candidates = [...proposed.value];
  const reports: FoundPaperReport[] = sorted.reports.map((report) => {
    if (!("propose" in report)) {
      return report;
    }
    const candidate = candidates.shift();
    return candidate === undefined ? { found: report.found, outcome: { kind: "not-resolved", message: "Not stored" } } : { found: report.found, outcome: { kind: "proposed", candidate } };
  });
  const ended = finishJob(library, jobId, { outcome: "succeeded", sessionId, summary: findPapersSummary(reports), ...modelField });
  if (!ended.ok) {
    return { ok: false, job: started.value, error: libraryError(ended) };
  }
  return { ok: true, job: ended.value, papers: reports };
}
