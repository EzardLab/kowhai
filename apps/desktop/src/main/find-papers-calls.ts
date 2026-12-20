import {
  relatedPapersInput,
  runFindPapersJob,
  type FindPapersJobError,
  type FindPapersJobInput,
  type FindPapersJobResult,
  type FoundPaperReport,
  type PaperLookup,
  type RelatedSeed,
} from "@kowhai/agent-runner";
import {
  getPaperCandidate,
  isPendingCandidate,
  listPaperCandidates,
  rejectPaperCandidate,
  verifyPaperCandidate,
  type AnyPaperCandidate,
  type Library,
  type Member,
  type PaperCandidate,
} from "@kowhai/core";
import { createMetadataLookup, fetchHttp } from "@kowhai/importer";
import {
  findPapersChannels,
  parseCandidateId,
  parseCandidateReject,
  parseTopic,
  type CandidateOutcome,
  type CandidateRejectInput,
  type FindPapersReport,
  type FoundRow,
  type PaperCandidateView,
} from "../shared/find-papers";
import { readLookupRecordings } from "./boundaries/lookup-recordings";
import { candidateMarks } from "./candidate-marks";
import { JobScheduler, type JobLane, type JobRequest, type ScheduledJob } from "./job-scheduler";
import { serveLibraryCall, type IpcHandle } from "./library-calls";
import type { LibraryHost } from "./library-host";

export interface FindPapersHost {
  readonly library: Library;
  readonly owner: () => Member;
}

export interface FindPapersDeps {
  readonly lookup: PaperLookup;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
  readonly run?: (library: Library, input: FindPapersJobInput) => Promise<FindPapersJobResult>;
}

export const findPapersTimeoutMs = 15 * 60_000;
export const claudePathEnv = "KOWHAI_CLAUDE_PATH";
export const lookupRecordingsEnv = "KOWHAI_LOOKUP_RECORDINGS";

export function findPapersLookup(env: Readonly<Record<string, string | undefined>>): PaperLookup {
  const recordings = env[lookupRecordingsEnv];
  return createMetadataLookup(recordings === undefined || recordings === "" ? fetchHttp() : readLookupRecordings(recordings));
}

function textAt(csl: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = csl[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function nameOf(person: unknown): string | undefined {
  if (typeof person !== "object" || person === null) {
    return undefined;
  }
  for (const key of ["family", "literal", "given"]) {
    const value: unknown = Reflect.get(person, key);
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return undefined;
}

export function authorLine(csl: Readonly<Record<string, unknown>>): string {
  const authors = csl["author"];
  if (!Array.isArray(authors)) {
    return "";
  }
  const names = authors.map(nameOf).filter((name): name is string => name !== undefined);
  if (names.length > 3) {
    return `${names.slice(0, 3).join("、")} 等`;
  }
  return names.join("、");
}

export function yearOf(csl: Readonly<Record<string, unknown>>): string | undefined {
  const issued = csl["issued"];
  if (typeof issued !== "object" || issued === null) {
    return undefined;
  }
  const parts: unknown = Reflect.get(issued, "date-parts");
  if (!Array.isArray(parts)) {
    return undefined;
  }
  const first: unknown = parts[0];
  const year: unknown = Array.isArray(first) ? first[0] : undefined;
  return typeof year === "number" || (typeof year === "string" && year !== "") ? String(year) : undefined;
}

export function toCandidateView(candidate: AnyPaperCandidate): PaperCandidateView {
  const csl = candidate.csl;
  const year = yearOf(csl);
  const venue = textAt(csl, "container-title");
  return {
    id: candidate.id,
    title: textAt(csl, "title") ?? candidate.doi ?? candidate.arxivId ?? "未命名論文",
    authors: authorLine(csl),
    reason: candidate.reason,
    state: candidate.state,
    ...(year === undefined ? {} : { year }),
    ...(venue === undefined ? {} : { venue }),
    ...(candidate.doi === undefined ? {} : { doi: candidate.doi }),
    ...(candidate.arxivId === undefined ? {} : { arxivId: candidate.arxivId }),
    ...(candidate.state === "rejected" ? { rejectReason: candidate.rejectionReason } : {}),
  };
}

export function listCandidates(library: Library): readonly PaperCandidateView[] {
  const marks = candidateMarks(library);
  return listPaperCandidates(library)
    .reverse()
    .map((candidate) => ({ ...toCandidateView(candidate), ...marks(candidate) }));
}

function pending(library: Library, candidateId: string): PaperCandidate<"pending"> | undefined {
  const candidate = getPaperCandidate(library, candidateId);
  return candidate !== undefined && isPendingCandidate(candidate) ? candidate : undefined;
}

const gone = "這篇論文已經處理過，或已不存在。";

export function confirmCandidate(host: FindPapersHost, candidateId: string): CandidateOutcome {
  const candidate = pending(host.library, candidateId);
  if (candidate === undefined) {
    return { ok: false, message: gone };
  }
  const result = verifyPaperCandidate(host.library, candidate, host.owner());
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export function rejectCandidate(host: FindPapersHost, input: CandidateRejectInput): CandidateOutcome {
  const reason = input.reason.trim();
  if (reason === "") {
    return { ok: false, message: "請寫下退回的原因。" };
  }
  const candidate = pending(host.library, input.candidateId);
  if (candidate === undefined) {
    return { ok: false, message: gone };
  }
  const result = rejectPaperCandidate(host.library, candidate, host.owner(), reason);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export function toFoundRow(report: FoundPaperReport): FoundRow {
  const { found, outcome } = report;
  return {
    title: found.title,
    outcome: outcome.kind,
    ...(found.doi === undefined ? {} : { doi: found.doi }),
    ...(found.arxivId === undefined ? {} : { arxivId: found.arxivId }),
    ...(outcome.kind === "not-resolved" ? { message: outcome.message } : {}),
  };
}

const stoppedSearch = "已停止找論文。";

export function failureMessage(error: FindPapersJobError): string {
  switch (error.kind) {
    case "not-installed":
      return "找不到 Claude Code。請先安裝並登入 Claude Code。";
    case "bad-cwd":
    case "spawn-failed":
      return "無法啟動 Claude Code。";
    case "timeout":
      return `超過 ${String(Math.round(error.timeoutMs / 60_000))} 分鐘沒有完成，已停止。`;
    case "cancelled":
      return stoppedSearch;
    case "claude-error":
      return `Claude Code 回報錯誤：${error.message}`;
    case "exited":
      return "Claude Code 意外結束。";
    case "bad-output":
    case "bad-papers":
      return "AI 的回覆格式不對，沒有存任何論文。";
    case "no-topic":
      return "請先寫下主題。";
    case "library":
      return `無法存進書庫：${error.message}`;
  }
}

export type FindPapersSearch = Pick<FindPapersJobInput, "topic" | "paperIds" | "promptFor">;

export class FindPapersService {
  private readonly lane: JobLane<FindPapersReport>;

  constructor(
    private readonly host: FindPapersHost,
    private readonly deps: FindPapersDeps,
    readonly scheduler: JobScheduler = new JobScheduler(),
  ) {
    this.lane = scheduler.lane<FindPapersReport>();
  }

  get running(): boolean {
    return this.scheduler.active.some((job) => job.kind === "find-papers");
  }

  start(topic: string): Promise<FindPapersReport> {
    return this.submit(topic).result;
  }

  startRelated(seed: RelatedSeed): Promise<FindPapersReport> {
    return this.submitRelated(seed).result;
  }

  submit(topic: string): ScheduledJob<FindPapersReport> {
    return this.lane.submit(this.request(`topic:${topic.toLocaleLowerCase()}`, topic, undefined, { topic }));
  }

  submitRelated(seed: RelatedSeed): ScheduledJob<FindPapersReport> {
    const search = relatedPapersInput(seed);
    return this.lane.submit(this.request(`related:${seed.paperId}`, search.topic, seed.paperId, search));
  }

  cancel(): boolean {
    return this.scheduler.cancelKind("find-papers");
  }

  private request(key: string, subject: string, paperId: string | undefined, search: FindPapersSearch): JobRequest<FindPapersReport> {
    return {
      kind: "find-papers",
      key,
      subject,
      ...(paperId === undefined ? {} : { paperId }),
      stopped: () => ({ ok: false, reason: "cancelled", message: stoppedSearch }),
      run: (signal, onJobStarted) => this.search(search, signal, onJobStarted),
    };
  }

  private async search(search: FindPapersSearch, signal: AbortSignal, onJobStarted: (jobId: string) => void): Promise<FindPapersReport> {
    const override = this.deps.env[claudePathEnv];
    const run = this.deps.run ?? runFindPapersJob;
    const result = await run(this.host.library, {
      ...search,
      requestedBy: this.host.owner().id,
      lookup: this.deps.lookup,
      timeoutMs: this.deps.timeoutMs ?? findPapersTimeoutMs,
      signal,
      onJobStarted,
      env: this.deps.env,
      ...(override === undefined || override === "" ? {} : { claudePath: override }),
    });
    if (!result.ok) {
      return { ok: false, reason: result.error.kind, message: failureMessage(result.error) };
    }
    return { ok: true, summary: result.job.summary ?? "", found: result.papers.map(toFoundRow) };
  }
}

export function serveFindPapers(ipc: IpcHandle, host: LibraryHost, service: FindPapersService): void {
  serveLibraryCall(ipc, host, { channel: findPapersChannels.start, parse: parseTopic, run: (_host, topic) => service.start(topic) });
  serveLibraryCall(ipc, host, { channel: findPapersChannels.cancel, parse: () => true, run: () => service.cancel() });
  serveLibraryCall(ipc, host, { channel: findPapersChannels.running, parse: () => true, run: () => service.running });
  serveLibraryCall(ipc, host, { channel: findPapersChannels.candidates, parse: () => true, run: (served) => listCandidates(served.library) });
  serveLibraryCall(ipc, host, { channel: findPapersChannels.confirm, parse: parseCandidateId, run: confirmCandidate });
  serveLibraryCall(ipc, host, { channel: findPapersChannels.reject, parse: parseCandidateReject, run: rejectCandidate });
}
