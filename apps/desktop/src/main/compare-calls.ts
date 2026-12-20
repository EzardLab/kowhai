import { emptyQuestions, maxCompareQuestions, runCompareJob, type CompareJobError, type CompareJobInput, type CompareJobResult } from "@kowhai/agent-runner";
import { getComparison, getPaper, type Comparison, type ComparisonQuestion, type Library, type Member } from "@kowhai/core";
import { agentJobChannels } from "../shared/agent-jobs";
import { comparisonChannels, parseCompareFillRequest, type CompareFillRequest, type CompareFillStart, type ComparisonFill } from "../shared/comparisons";
import { jobStart } from "./agent-job-calls";
import { claudePathEnv } from "./find-papers-calls";
import { JobScheduler, type JobLane, type ScheduledJob } from "./job-scheduler";
import { serveLibraryCall, type IpcHandle, type LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export interface CompareHost {
  readonly library: Library;
  readonly owner: () => Member;
  readonly readPaperFile: (sha256: string) => Promise<Uint8Array | undefined>;
}

export interface CompareDeps {
  readonly readPages: (bytes: Uint8Array) => Promise<readonly string[]>;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
  readonly run?: (library: Library, input: CompareJobInput) => Promise<CompareJobResult>;
}

export type CompareSkipReason = "no-pdf" | "not-here" | "unreadable" | "busy" | "failed";

export interface CompareSkip {
  readonly paperId: string;
  readonly reason: CompareSkipReason;
  readonly message: string;
}

export type CompareReport =
  | { readonly ok: true; readonly comparisonId: string; readonly filled: number; readonly dropped: number; readonly skipped: readonly CompareSkip[] }
  | { readonly ok: false; readonly comparisonId: string; readonly reason: string; readonly message: string };

export const compareTimeoutMs = 10 * 60_000;

const stoppedFill = "已停止填寫比較表。";
export const noPdfMessage = "這篇論文沒有 PDF，AI 沒有內容可讀。";
const busyMessage = "這一列已經有 AI 在填。";
const deletedMessage = "比較表已經被刪掉了。";

export function compareFailureMessage(error: CompareJobError): string {
  switch (error.kind) {
    case "not-installed":
      return "找不到 Claude Code。請先安裝並登入 Claude Code。";
    case "bad-cwd":
    case "spawn-failed":
      return "無法啟動 Claude Code。";
    case "timeout":
      return `超過 ${String(Math.round(error.timeoutMs / 60_000))} 分鐘沒有完成，已停止。`;
    case "cancelled":
      return stoppedFill;
    case "claude-error":
      return `Claude Code 回報錯誤：${error.message}`;
    case "exited":
      return "Claude Code 意外結束。";
    case "bad-output":
    case "bad-answers":
      return "AI 的回覆格式不對，沒有存答案。";
    case "no-support":
      return "AI 的答案在原文裡都找不到出處，沒有存答案。";
    case "no-pages":
    case "no-text":
      return "這份 PDF 讀不到文字，可能是掃描檔。";
    case "no-questions":
      return "比較表還沒有問題。";
    case "too-many-questions":
      return `一次最多問 ${String(maxCompareQuestions)} 個問題。`;
    case "library":
      return `無法存進書庫：${error.message}`;
  }
}

const stopsTheWalk: ReadonlySet<CompareJobError["kind"]> = new Set(["not-installed", "bad-cwd", "spawn-failed", "cancelled"]);
const claudeFailures: ReadonlySet<CompareJobError["kind"]> = new Set(["claude-error", "exited"]);
export const claudeFailuresInARow = 2;

function failed(comparisonId: string, reason: string, message: string): CompareReport {
  return { ok: false, comparisonId, reason, message };
}

function hasPdf(library: Library, paperId: string): boolean {
  return getPaper(library, paperId)?.sha256 !== undefined;
}

interface Fill {
  readonly comparisonId: string;
  readonly paperId?: string;
}

const tableKey = (comparisonId: string): string => `table:${comparisonId}`;
const rowKey = (comparisonId: string, paperId: string): string => `row:${comparisonId}:${paperId}`;

export class CompareService {
  private readonly lane: JobLane<CompareReport>;
  private readonly fills = new Map<string, Fill>();
  private readonly tableLeft = new Map<string, Set<string>>();
  private readonly rowsBusy = new Map<string, string>();

  constructor(
    private readonly host: CompareHost,
    private readonly deps: CompareDeps,
    readonly scheduler: JobScheduler = new JobScheduler(),
  ) {
    this.lane = scheduler.lane<CompareReport>();
  }

  get filling(): readonly ComparisonFill[] {
    return this.scheduler.active.flatMap((job) => {
      const fill = this.fills.get(job.id);
      if (fill === undefined) {
        return [];
      }
      return [
        {
          taskId: job.id,
          comparisonId: fill.comparisonId,
          ...(fill.paperId === undefined ? {} : { paperId: fill.paperId }),
          state: job.state,
          ...(job.place === undefined ? {} : { place: job.place }),
        },
      ];
    });
  }

  fill(request: CompareFillRequest): Promise<CompareReport> {
    const job = this.submit(request);
    return "ok" in job ? Promise.resolve(job) : job.result;
  }

  submit(request: CompareFillRequest): ScheduledJob<CompareReport> | CompareReport {
    const { library } = this.host;
    const { comparisonId, paperId } = request;
    const comparison = getComparison(library, comparisonId);
    if (comparison === undefined) {
      return failed(comparisonId, "unknown", "找不到這個比較表，可能已經在另一台電腦刪掉了。");
    }
    if (comparison.questions.length === 0) {
      return failed(comparisonId, "no-questions", "先寫下要比較的問題，AI 才知道要填什麼。");
    }
    if (paperId !== undefined && !comparison.paperIds.includes(paperId)) {
      return failed(comparisonId, "unknown", "這篇論文不在比較表裡。");
    }
    const scope = paperId === undefined ? comparison.paperIds : [paperId];
    const withPdf = scope.filter((each) => hasPdf(library, each));
    if (withPdf.length === 0) {
      return failed(comparisonId, "no-pdf", paperId === undefined ? "比較表裡的論文都沒有 PDF，AI 沒有內容可讀。" : noPdfMessage);
    }
    const toFill = withPdf.filter((each) => emptyQuestions(library, comparison, each).length > 0);
    if (toFill.length === 0) {
      return failed(comparisonId, "full", "每一格都已經有答案，或有 AI 的答案在等確認。");
    }
    const left = this.tableLeft.get(comparisonId);
    const joinsTable = paperId === undefined || left?.has(paperId) === true;
    const key = joinsTable ? tableKey(comparisonId) : rowKey(comparisonId, paperId);
    const title = paperId === undefined ? "" : (getPaper(library, paperId)?.csl.title.trim() ?? "");
    const job = this.lane.submit({
      kind: "compare",
      key,
      subject: paperId === undefined || joinsTable ? comparison.name : `${comparison.name}：${title === "" ? "未命名論文" : title}`,
      ...(paperId === undefined || joinsTable ? {} : { paperId }),
      stopped: () => failed(comparisonId, "cancelled", stoppedFill),
      refused: (message) => failed(comparisonId, "not-queued", message),
      run: (signal, onJobStarted) => this.walk(comparisonId, joinsTable ? undefined : paperId, signal, onJobStarted),
    });
    if (job.joined || job.id === "") {
      return job;
    }
    this.track(job, joinsTable ? { comparisonId } : { comparisonId, paperId }, toFill);
    return job;
  }

  private track(job: ScheduledJob<CompareReport>, fill: Fill, toFill: readonly string[]): void {
    this.fills.set(job.id, fill);
    const row = fill.paperId === undefined ? undefined : rowKey(fill.comparisonId, fill.paperId);
    const left = new Set(toFill);
    if (row === undefined) {
      this.tableLeft.set(fill.comparisonId, left);
    } else {
      this.rowsBusy.set(row, job.id);
    }
    const forget = (): void => {
      this.fills.delete(job.id);
      if (row === undefined && this.tableLeft.get(fill.comparisonId) === left) {
        this.tableLeft.delete(fill.comparisonId);
      }
      if (row !== undefined && this.rowsBusy.get(row) === job.id) {
        this.rowsBusy.delete(row);
      }
    };
    job.result.then(forget, forget);
  }

  private async walk(comparisonId: string, onlyPaper: string | undefined, signal: AbortSignal, onJobStarted: (jobId: string) => void): Promise<CompareReport> {
    const { library } = this.host;
    const first = getComparison(library, comparisonId);
    if (first === undefined) {
      return failed(comparisonId, "unknown", deletedMessage);
    }
    const order = onlyPaper === undefined ? first.paperIds : [onlyPaper];
    let failuresInARow = 0;
    const skipped: CompareSkip[] = [];
    let filled = 0;
    let dropped = 0;
    const startedJobs: string[] = [];
    const done = (paperId: string): void => {
      if (onlyPaper === undefined) {
        this.tableLeft.get(comparisonId)?.delete(paperId);
      }
    };
    for (const paperId of order) {
      if (signal.aborted) {
        return failed(comparisonId, "cancelled", stoppedFill);
      }
      const comparison = getComparison(library, comparisonId);
      if (comparison === undefined) {
        return failed(comparisonId, "unknown", deletedMessage);
      }
      const paper = getPaper(library, paperId);
      const questions = emptyQuestions(library, comparison, paperId).slice(0, maxCompareQuestions);
      if (!comparison.paperIds.includes(paperId) || paper === undefined || questions.length === 0) {
        done(paperId);
        continue;
      }
      if (onlyPaper === undefined && this.rowsBusy.has(rowKey(comparisonId, paperId))) {
        done(paperId);
        skipped.push({ paperId, reason: "busy", message: busyMessage });
        continue;
      }
      if (onlyPaper === undefined) {
        this.tableLeft.get(comparisonId)?.add(paperId);
      }
      const outcome = await this.fillPaper(comparison, paperId, paper.csl.title, paper.sha256, questions, signal, (jobId) => {
        startedJobs.push(jobId);
        onJobStarted(jobId);
      });
      done(paperId);
      if ("stop" in outcome) {
        return outcome.stop;
      }
      if ("skip" in outcome) {
        skipped.push(outcome.skip);
        failuresInARow = outcome.claudeFailed === true ? failuresInARow + 1 : 0;
        if (failuresInARow >= claudeFailuresInARow) {
          return failed(comparisonId, outcome.failure ?? "failed", outcome.skip.message);
        }
        continue;
      }
      failuresInARow = 0;
      filled += outcome.filled;
      dropped += outcome.dropped;
    }
    if (startedJobs.length === 0) {
      const [firstSkip] = skipped;
      return firstSkip === undefined ? failed(comparisonId, "full", "沒有空的格子要填。") : failed(comparisonId, firstSkip.reason, firstSkip.message);
    }
    return { ok: true, comparisonId, filled, dropped, skipped };
  }

  private async fillPaper(
    comparison: Comparison,
    paperId: string,
    title: string,
    sha256: string | undefined,
    questions: readonly ComparisonQuestion[],
    signal: AbortSignal,
    onJobStarted: (jobId: string) => void,
  ): Promise<{ readonly filled: number; readonly dropped: number } | { readonly skip: CompareSkip; readonly claudeFailed?: boolean; readonly failure?: string } | { readonly stop: CompareReport }> {
    if (sha256 === undefined) {
      return { skip: { paperId, reason: "no-pdf", message: noPdfMessage } };
    }
    const bytes = await this.host.readPaperFile(sha256);
    if (bytes === undefined) {
      return { skip: { paperId, reason: "not-here", message: "這台電腦上還沒有這篇論文的 PDF。請先同步或重新加入。" } };
    }
    let pages: readonly string[];
    try {
      pages = await this.deps.readPages(bytes);
    } catch (error) {
      return { skip: { paperId, reason: "unreadable", message: `讀不了這份 PDF：${error instanceof Error ? error.message : String(error)}` } };
    }
    const override = this.deps.env[claudePathEnv];
    const run = this.deps.run ?? runCompareJob;
    const result = await run(this.host.library, {
      comparisonId: comparison.id,
      tableName: comparison.name,
      paperId,
      requestedBy: this.host.owner().id,
      title,
      pages,
      questions,
      timeoutMs: this.deps.timeoutMs ?? compareTimeoutMs,
      signal,
      onJobStarted,
      env: this.deps.env,
      ...(override === undefined || override === "" ? {} : { claudePath: override }),
    });
    if (result.ok) {
      return { filled: result.cells.length, dropped: result.dropped };
    }
    const message = compareFailureMessage(result.error);
    if (stopsTheWalk.has(result.error.kind)) {
      return { stop: failed(comparison.id, result.error.kind, message) };
    }
    return { skip: { paperId, reason: "failed", message }, claudeFailed: claudeFailures.has(result.error.kind), failure: result.error.kind };
  }
}

export function compareFillCall(service: Pick<CompareService, "submit" | "scheduler">, channel: string = comparisonChannels.fill): LibraryCall<CompareFillRequest, CompareFillStart> {
  return {
    channel,
    parse: parseCompareFillRequest,
    run: (_host, request) => jobStart(service.scheduler, service.submit(request)),
  };
}

export function compareFillJobCall(service: Pick<CompareService, "submit" | "scheduler">): LibraryCall<CompareFillRequest, CompareFillStart> {
  return compareFillCall(service, agentJobChannels.compareFill);
}

export function serveCompareFill(ipc: IpcHandle, host: LibraryHost, service: CompareService): void {
  serveLibraryCall(ipc, host, compareFillCall(service));
  serveLibraryCall(ipc, host, { channel: comparisonChannels.filling, parse: () => true, run: () => service.filling });
}
