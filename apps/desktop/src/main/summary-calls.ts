import { runSummaryJob, type SummaryJobError, type SummaryJobInput, type SummaryJobResult } from "@kowhai/agent-runner";
import { getPaper, getSummary, isPendingSummary, listPapers, listSummaries, rejectSummary, verifySummary, type Library, type Member, type PaperSummary } from "@kowhai/core";
import { agentJobChannels, type JobStart } from "../shared/agent-jobs";
import { parsePaperId } from "../shared/claims";
import type { ReviewOutcome } from "../shared/review";
import { parseSummaryConfirm, parseSummaryReject, summaryChannels, type SummaryConfirm, type SummaryReject, type SummaryReport, type WaitingSummary } from "../shared/summaries";
import { jobStart } from "./agent-job-calls";
import { claudePathEnv } from "./find-papers-calls";
import { serveLibraryCall, type IpcHandle, type LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";
import { JobScheduler, type JobLane, type ScheduledJob } from "./job-scheduler";

export interface SummaryHost {
  readonly library: Library;
  readonly owner: () => Member;
  readonly readPaperFile: (sha256: string) => Promise<Uint8Array | undefined>;
}

export interface SummaryDeps {
  readonly readPages: (bytes: Uint8Array) => Promise<readonly string[]>;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
  readonly run?: (library: Library, input: SummaryJobInput) => Promise<SummaryJobResult>;
}

export const summaryTimeoutMs = 10 * 60_000;

const stoppedSummary = "已停止寫摘要。";

export function summaryFailureMessage(error: SummaryJobError): string {
  switch (error.kind) {
    case "not-installed":
      return "找不到 Claude Code。請先安裝並登入 Claude Code。";
    case "bad-cwd":
    case "spawn-failed":
      return "無法啟動 Claude Code。";
    case "timeout":
      return `超過 ${String(Math.round(error.timeoutMs / 60_000))} 分鐘沒有完成，已停止。`;
    case "cancelled":
      return stoppedSummary;
    case "claude-error":
      return `Claude Code 回報錯誤：${error.message}`;
    case "exited":
      return "Claude Code 意外結束。";
    case "bad-output":
    case "bad-summary":
      return "AI 的回覆格式不對，沒有存摘要。";
    case "no-support":
      return "AI 寫的句子在原文裡都找不到出處，沒有存摘要。";
    case "no-pages":
    case "no-text":
      return "這份 PDF 讀不到文字，可能是掃描檔。";
    case "library":
      return `無法存進書庫：${error.message}`;
  }
}

function failed(paperId: string, reason: string, message: string): SummaryReport {
  return { ok: false, paperId, reason, message };
}

export class SummaryService {
  private readonly lane: JobLane<SummaryReport>;

  constructor(
    private readonly host: SummaryHost,
    private readonly deps: SummaryDeps,
    readonly scheduler: JobScheduler = new JobScheduler(),
  ) {
    this.lane = scheduler.lane<SummaryReport>();
  }

  get running(): string | null {
    return this.scheduler.active.find((job) => job.kind === "summarize" && job.state === "running")?.paperId ?? null;
  }

  write(paperId: string): Promise<SummaryReport> {
    const job = this.submit(paperId);
    return "ok" in job ? Promise.resolve(job) : job.result;
  }

  submit(paperId: string): ScheduledJob<SummaryReport> | SummaryReport {
    const paper = getPaper(this.host.library, paperId);
    if (paper === undefined) {
      return failed(paperId, "unknown", "書庫裡沒有這篇論文。");
    }
    const sha256 = paper.sha256;
    if (sha256 === undefined) {
      return failed(paperId, "no-pdf", "這篇論文沒有 PDF，AI 沒有內容可讀。");
    }
    return this.lane.submit({
      kind: "summarize",
      key: paperId,
      subject: paper.csl.title,
      paperId,
      stopped: () => failed(paperId, "cancelled", stoppedSummary),
      refused: (message) => failed(paperId, "not-queued", message),
      run: (signal, onJobStarted) => this.run(paperId, paper.csl.title, sha256, signal, onJobStarted),
    });
  }

  private async run(paperId: string, title: string, sha256: string, signal: AbortSignal, onJobStarted: (jobId: string) => void): Promise<SummaryReport> {
    const bytes = await this.host.readPaperFile(sha256);
    if (bytes === undefined) {
      return failed(paperId, "not-here", "這台電腦上還沒有這篇論文的 PDF。請先同步或重新加入。");
    }
    let pages: readonly string[];
    try {
      pages = await this.deps.readPages(bytes);
    } catch (error) {
      return failed(paperId, "unreadable", `讀不了這份 PDF：${error instanceof Error ? error.message : String(error)}`);
    }
    const override = this.deps.env[claudePathEnv];
    const run = this.deps.run ?? runSummaryJob;
    const result = await run(this.host.library, {
      paperId,
      requestedBy: this.host.owner().id,
      title,
      pages,
      timeoutMs: this.deps.timeoutMs ?? summaryTimeoutMs,
      signal,
      onJobStarted,
      env: this.deps.env,
      ...(override === undefined || override === "" ? {} : { claudePath: override }),
    });
    return result.ok ? { ok: true, paperId, dropped: result.dropped } : failed(paperId, result.error.kind, summaryFailureMessage(result.error));
  }
}

function paperTitle(library: Library, paperId: string): string {
  const title = getPaper(library, paperId)?.csl.title.trim();
  return title === undefined || title === "" ? "未命名論文" : title;
}

export function listWaitingSummaries(library: Library): readonly WaitingSummary[] {
  const papers = new Set(listPapers(library).map((paper) => paper.id));
  return listSummaries(library, { state: "pending" })
    .filter((summary) => papers.has(summary.paperId))
    .map((summary) => ({ id: summary.id, paperId: summary.paperId, title: paperTitle(library, summary.paperId), text: summary.text }));
}

const gone = "這份摘要已經處理過，或已不存在。";

function pending(library: Library, summaryId: string): PaperSummary<"pending"> | undefined {
  const summary = getSummary(library, summaryId);
  return summary !== undefined && isPendingSummary(summary) ? summary : undefined;
}

export function confirmSummary(host: Pick<SummaryHost, "library" | "owner">, input: SummaryConfirm): ReviewOutcome {
  const summary = pending(host.library, input.summaryId);
  if (summary === undefined) {
    return { ok: false, message: gone };
  }
  const result = verifySummary(host.library, summary, host.owner(), input.text === undefined ? undefined : { text: input.text });
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export function rejectWaitingSummary(host: Pick<SummaryHost, "library" | "owner">, input: SummaryReject): ReviewOutcome {
  const summary = pending(host.library, input.summaryId);
  if (summary === undefined) {
    return { ok: false, message: gone };
  }
  const result = rejectSummary(host.library, summary, host.owner(), input.reason);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export function summarizeJobCall(service: Pick<SummaryService, "submit" | "scheduler">): LibraryCall<string, JobStart> {
  return {
    channel: agentJobChannels.summarize,
    parse: parsePaperId,
    run: (_host, paperId) => jobStart(service.scheduler, service.submit(paperId)),
  };
}

export function serveSummaries(ipc: IpcHandle, host: LibraryHost, service: SummaryService): void {
  serveLibraryCall(ipc, host, { channel: summaryChannels.write, parse: parsePaperId, run: (_host, paperId) => service.write(paperId) });
  serveLibraryCall(ipc, host, { channel: summaryChannels.running, parse: () => true, run: () => service.running });
  serveLibraryCall(ipc, host, { channel: summaryChannels.waiting, parse: () => true, run: (current) => listWaitingSummaries(current.library) });
  serveLibraryCall(ipc, host, { channel: summaryChannels.confirm, parse: parseSummaryConfirm, run: (current, input) => confirmSummary(current, input) });
  serveLibraryCall(ipc, host, { channel: summaryChannels.reject, parse: parseSummaryReject, run: (current, input) => rejectWaitingSummary(current, input) });
}
