import { runClaimsJob, type ClaimsJobError, type ClaimsJobInput, type ClaimsJobResult } from "@kowhai/agent-runner";
import { getPaper, type Library, type Member } from "@kowhai/core";
import { claimsChannels, parsePaperId, type ExtractClaimsReport } from "../shared/claims";
import { claudePathEnv } from "./find-papers-calls";
import { serveLibraryCall, type IpcHandle } from "./library-calls";
import type { LibraryHost } from "./library-host";
import { JobScheduler, type JobLane, type ScheduledJob } from "./job-scheduler";

export interface ClaimsHost {
  readonly library: Library;
  readonly owner: () => Member;
  readonly readPaperFile: (sha256: string) => Promise<Uint8Array | undefined>;
}

export interface ClaimsDeps {
  readonly readPages: (bytes: Uint8Array) => Promise<readonly string[]>;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
  readonly run?: (library: Library, input: ClaimsJobInput) => Promise<ClaimsJobResult>;
}

export const extractClaimsTimeoutMs = 15 * 60_000;

const stoppedExtraction = "已停止擷取論點。";

export function claimsFailureMessage(error: ClaimsJobError): string {
  switch (error.kind) {
    case "not-installed":
      return "找不到 Claude Code。請先安裝並登入 Claude Code。";
    case "bad-cwd":
    case "spawn-failed":
      return "無法啟動 Claude Code。";
    case "timeout":
      return `超過 ${String(Math.round(error.timeoutMs / 60_000))} 分鐘沒有完成，已停止。`;
    case "cancelled":
      return stoppedExtraction;
    case "claude-error":
      return `Claude Code 回報錯誤：${error.message}`;
    case "exited":
      return "Claude Code 意外結束。";
    case "bad-output":
    case "bad-claims":
      return "AI 的回覆格式不對，沒有存任何論點。";
    case "no-pages":
    case "no-text":
      return "這份 PDF 讀不到文字，可能是掃描檔。";
    case "library":
      return `無法存進書庫：${error.message}`;
  }
}

function failed(paperId: string, reason: string, message: string): ExtractClaimsReport {
  return { ok: false, paperId, reason, message };
}

export class ClaimsService {
  private readonly lane: JobLane<ExtractClaimsReport>;

  constructor(
    private readonly host: ClaimsHost,
    private readonly deps: ClaimsDeps,
    readonly scheduler: JobScheduler = new JobScheduler(),
  ) {
    this.lane = scheduler.lane<ExtractClaimsReport>();
  }

  get running(): string | null {
    return this.scheduler.active.find((job) => job.kind === "extract-claims" && job.state === "running")?.paperId ?? null;
  }

  extract(paperId: string): Promise<ExtractClaimsReport> {
    const job = this.submit(paperId);
    return "ok" in job ? Promise.resolve(job) : job.result;
  }

  submit(paperId: string): ScheduledJob<ExtractClaimsReport> | ExtractClaimsReport {
    const paper = getPaper(this.host.library, paperId);
    if (paper === undefined) {
      return failed(paperId, "unknown", "書庫裡沒有這篇論文。");
    }
    const sha256 = paper.sha256;
    if (sha256 === undefined) {
      return failed(paperId, "no-pdf", "這篇論文沒有 PDF，AI 沒有內容可讀。");
    }
    return this.lane.submit({
      kind: "extract-claims",
      key: paperId,
      subject: paper.csl.title,
      paperId,
      stopped: () => failed(paperId, "cancelled", stoppedExtraction),
      run: (signal, onJobStarted) => this.run(paperId, paper.csl.title, sha256, signal, onJobStarted),
    });
  }

  cancel(): boolean {
    return this.scheduler.cancelKind("extract-claims");
  }

  private async run(paperId: string, title: string, sha256: string, signal: AbortSignal, onJobStarted: (jobId: string) => void): Promise<ExtractClaimsReport> {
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
    const run = this.deps.run ?? runClaimsJob;
    const result = await run(this.host.library, {
      paperId,
      requestedBy: this.host.owner().id,
      title,
      pages,
      timeoutMs: this.deps.timeoutMs ?? extractClaimsTimeoutMs,
      signal,
      onJobStarted,
      env: this.deps.env,
      ...(override === undefined || override === "" ? {} : { claudePath: override }),
    });
    if (!result.ok) {
      return failed(paperId, result.error.kind, claimsFailureMessage(result.error));
    }
    const flagged = result.claims.filter((each) => each.check.kind !== "matched").length;
    return { ok: true, paperId, proposed: result.claims.length, flagged };
  }
}

export function serveClaims(ipc: IpcHandle, host: LibraryHost, service: ClaimsService): void {
  serveLibraryCall(ipc, host, { channel: claimsChannels.extract, parse: parsePaperId, run: (_host, paperId) => service.extract(paperId) });
  serveLibraryCall(ipc, host, { channel: claimsChannels.cancel, parse: () => true, run: () => service.cancel() });
  serveLibraryCall(ipc, host, { channel: claimsChannels.running, parse: () => true, run: () => service.running });
}
