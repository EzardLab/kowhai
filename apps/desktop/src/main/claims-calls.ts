import { runClaimsJob, type ClaimsJobError, type ClaimsJobInput, type ClaimsJobResult } from "@kowhai/agent-runner";
import { getPaper, type Library, type Member } from "@kowhai/core";
import { claimsChannels, parsePaperId, type ExtractClaimsReport } from "../shared/claims";
import { claudePathEnv } from "./find-papers-calls";
import { serveLibraryCall, type IpcHandle } from "./library-calls";
import type { LibraryHost } from "./library-host";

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
      return "已停止擷取論點。";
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
  private controller: AbortController | undefined;
  private paperId: string | undefined;
  private jobId: string | undefined;

  constructor(
    private readonly host: ClaimsHost,
    private readonly deps: ClaimsDeps,
  ) {}

  get running(): string | null {
    return this.paperId ?? null;
  }

  get runningJob(): string | undefined {
    return this.jobId;
  }

  async extract(paperId: string, onJobStarted?: (jobId: string) => void): Promise<ExtractClaimsReport> {
    if (this.controller !== undefined) {
      return failed(paperId, "busy", "AI 正在擷取另一篇論文的論點，請等它完成或先停止。");
    }
    const paper = getPaper(this.host.library, paperId);
    if (paper === undefined) {
      return failed(paperId, "unknown", "書庫裡沒有這篇論文。");
    }
    if (paper.sha256 === undefined) {
      return failed(paperId, "no-pdf", "這篇論文沒有 PDF，AI 沒有內容可讀。");
    }
    const controller = new AbortController();
    this.controller = controller;
    this.paperId = paperId;
    try {
      const bytes = await this.host.readPaperFile(paper.sha256);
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
        title: paper.csl.title,
        pages,
        timeoutMs: this.deps.timeoutMs ?? extractClaimsTimeoutMs,
        signal: controller.signal,
        onJobStarted: (jobId) => {
          this.jobId = jobId;
          onJobStarted?.(jobId);
        },
        env: this.deps.env,
        ...(override === undefined || override === "" ? {} : { claudePath: override }),
      });
      if (!result.ok) {
        return failed(paperId, result.error.kind, claimsFailureMessage(result.error));
      }
      const flagged = result.claims.filter((each) => each.check.kind !== "matched").length;
      return { ok: true, paperId, proposed: result.claims.length, flagged };
    } finally {
      this.controller = undefined;
      this.paperId = undefined;
      this.jobId = undefined;
    }
  }

  cancel(): boolean {
    if (this.controller === undefined) {
      return false;
    }
    this.controller.abort();
    return true;
  }
}

export function serveClaims(ipc: IpcHandle, host: LibraryHost, service: ClaimsService): void {
  serveLibraryCall(ipc, host, { channel: claimsChannels.extract, parse: parsePaperId, run: (_host, paperId) => service.extract(paperId) });
  serveLibraryCall(ipc, host, { channel: claimsChannels.cancel, parse: () => true, run: () => service.cancel() });
  serveLibraryCall(ipc, host, { channel: claimsChannels.running, parse: () => true, run: () => service.running });
}
