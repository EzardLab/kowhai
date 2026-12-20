import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SummaryJobInput, SummaryJobResult } from "@kowhai/agent-runner";
import { addPaper, currentSummary, ensureMember, getSummary, listSummaries, openLibrary, proposeSummary, removePaper, startJob, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { agentJobChannels } from "../shared/agent-jobs";
import { summaryChannels } from "../shared/summaries";
import { JobScheduler } from "./job-scheduler";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";
import { confirmSummary, listWaitingSummaries, rejectWaitingSummary, serveSummaries, summarizeJobCall, summaryFailureMessage, SummaryService, type SummaryHost } from "./summary-calls";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;
const pdfBytes = new Uint8Array([37, 80, 68, 70]);
const pages = ["The twin reproduced the outlet temperature within 0.4 K.", "A full transient takes 1.8 s."];

interface Setup {
  readonly host: SummaryHost;
  readonly withPdf: string;
  readonly referenceOnly: string;
  readonly missingFile: string;
}

function setup(): Setup {
  let id = 0;
  let second = 0;
  const library: Library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 20, 9, 0, (second += 1))).toISOString(),
  });
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const add = (title: string, sha256?: string): string => {
    const paper = addPaper(library, owner.id, { csl: { type: "article-journal", title }, ...(sha256 === undefined ? {} : { sha256 }) });
    if (!paper.ok) {
      throw new Error(paper.message);
    }
    return paper.value.id;
  };
  const withPdf = add("A reduced-order digital twin", "a".repeat(64));
  const referenceOnly = add("Only a reference");
  const missingFile = add("PDF on another computer", "b".repeat(64));
  const files = new Map([["a".repeat(64), pdfBytes]]);
  return {
    host: { library, owner: () => member.value, readPaperFile: (sha256) => Promise.resolve(files.get(sha256)) },
    withPdf,
    referenceOnly,
    missingFile,
  };
}

function proposeOne(library: Library, input: SummaryJobInput): Promise<SummaryJobResult> {
  const job = startJob(library, input.requestedBy, { kind: "summarize", paperIds: [input.paperId] });
  if (!job.ok) {
    throw new Error(job.message);
  }
  input.onJobStarted?.(job.value.id);
  const summary = proposeSummary(library, { jobId: job.value.id, paperId: input.paperId, text: "The twin is accurate. It runs fast. It needs sensors." });
  if (!summary.ok) {
    throw new Error(summary.message);
  }
  return Promise.resolve({ ok: true, job: job.value, summary: summary.value, dropped: 1 });
}

describe("SummaryService", () => {
  it("reads the paper's stored PDF, runs the summary job on its pages and reports how many sentences were left out", async () => {
    const { host, withPdf } = setup();
    const seen: SummaryJobInput[] = [];
    const read: Uint8Array[] = [];
    const service = new SummaryService(host, {
      readPages: (bytes) => {
        read.push(bytes);
        return Promise.resolve(pages);
      },
      env: { KOWHAI_CLAUDE_PATH: "/fake/claude" },
      run: (library, input) => {
        seen.push(input);
        return proposeOne(library, input);
      },
    });
    expect(await service.write(withPdf)).toEqual({ ok: true, paperId: withPdf, dropped: 1 });
    expect(read).toEqual([pdfBytes]);
    expect(seen[0]).toMatchObject({ paperId: withPdf, requestedBy: owner.id, title: "A reduced-order digital twin", pages, claudePath: "/fake/claude" });
    expect(listSummaries(host.library, { paperId: withPdf, state: "pending" })).toHaveLength(1);
    expect(service.running).toBeNull();
  });

  it("does not start Claude Code for a paper with no PDF, a PDF not on this computer, an unknown paper or an unreadable PDF", async () => {
    const { host, withPdf, referenceOnly, missingFile } = setup();
    let runs = 0;
    const run = (library: Library, input: SummaryJobInput): Promise<SummaryJobResult> => {
      runs += 1;
      return proposeOne(library, input);
    };
    const service = new SummaryService(host, { readPages: () => Promise.resolve(pages), env: {}, run });
    expect(await service.write(referenceOnly)).toMatchObject({ ok: false, reason: "no-pdf" });
    expect(await service.write(missingFile)).toMatchObject({ ok: false, reason: "not-here" });
    expect(await service.write("nobody")).toMatchObject({ ok: false, reason: "unknown" });
    const locked = new SummaryService(host, { readPages: () => Promise.reject(new Error("它有密碼保護")), env: {}, run });
    expect(await locked.write(withPdf)).toEqual({ ok: false, paperId: withPdf, reason: "unreadable", message: "讀不了這份 PDF：它有密碼保護" });
    expect(runs).toBe(0);
  });

  it("runs papers side by side, joins a second ask for the same paper, waits in the queue when full, and stops each on its own", async () => {
    const { host, withPdf, missingFile } = setup();
    const signals: AbortSignal[] = [];
    const scheduler = new JobScheduler({ limit: 1 });
    const service = new SummaryService(
      host,
      {
        readPages: () => Promise.resolve(pages),
        env: {},
        run: (_library, input) => {
          const signal = input.signal;
          if (signal !== undefined) {
            signals.push(signal);
          }
          input.onJobStarted?.("job-1");
          return new Promise((done) => {
            signal?.addEventListener("abort", () => {
              done({ ok: false, job: undefined, error: { kind: "cancelled" } });
            });
          });
        },
      },
      scheduler,
    );
    const first = service.submit(withPdf);
    if ("ok" in first) {
      throw new Error("the paper has a PDF");
    }
    await expect.poll(() => signals.length).toBe(1);
    expect(service.running).toBe(withPdf);
    expect(scheduler.runningJobs).toEqual(["job-1"]);
    expect(service.submit(withPdf)).toMatchObject({ id: first.id, joined: true });
    const queued = service.submit(missingFile);
    if ("ok" in queued) {
      throw new Error("the paper has a PDF");
    }
    expect(scheduler.place(queued.id)).toBe(1);
    expect(scheduler.cancel(queued.id)).toBe(true);
    expect(await queued.result).toEqual({ ok: false, paperId: missingFile, reason: "cancelled", message: "已停止寫摘要。" });
    expect(scheduler.cancel("job-1")).toBe(true);
    expect(await first.result).toEqual({ ok: false, paperId: withPdf, reason: "cancelled", message: "已停止寫摘要。" });
    expect(service.running).toBeNull();
  });

  it("explains each way the job can fail in words a reader understands", () => {
    expect(summaryFailureMessage({ kind: "not-installed", searched: [] })).toContain("找不到 Claude Code");
    expect(summaryFailureMessage({ kind: "timeout", timeoutMs: 10 * 60_000 })).toBe("超過 10 分鐘沒有完成，已停止。");
    expect(summaryFailureMessage({ kind: "no-support" })).toContain("找不到出處");
    expect(summaryFailureMessage({ kind: "bad-summary", message: "x" })).toContain("沒有存摘要");
    expect(summaryFailureMessage({ kind: "library", code: "paper-not-found", message: "gone" })).toBe("無法存進書庫：gone");
  });
});

describe("reviewing a summary", () => {
  it("lists waiting summaries with their paper's title, and confirms one with an edit", async () => {
    const { host, withPdf, referenceOnly } = setup();
    const service = new SummaryService(host, { readPages: () => Promise.resolve(pages), env: {}, run: proposeOne });
    await service.write(withPdf);
    const [waiting] = listWaitingSummaries(host.library);
    expect(waiting).toMatchObject({ paperId: withPdf, title: "A reduced-order digital twin", text: "The twin is accurate. It runs fast. It needs sensors." });
    if (waiting === undefined) {
      return;
    }
    expect(confirmSummary(host, { summaryId: waiting.id, text: "The twin is accurate." })).toEqual({ ok: true });
    expect(currentSummary(host.library, withPdf)).toMatchObject({ text: "The twin is accurate.", originalText: "The twin is accurate. It runs fast. It needs sensors.", verifiedBy: owner.id });
    expect(listWaitingSummaries(host.library)).toEqual([]);
    expect(confirmSummary(host, { summaryId: waiting.id })).toEqual({ ok: false, message: "這份摘要已經處理過，或已不存在。" });
    expect(listWaitingSummaries(host.library).map((each) => each.paperId)).not.toContain(referenceOnly);
  });

  it("rejects a waiting summary with a reason, and refuses an empty one", async () => {
    const { host, withPdf } = setup();
    const service = new SummaryService(host, { readPages: () => Promise.resolve(pages), env: {}, run: proposeOne });
    await service.write(withPdf);
    const [waiting] = listWaitingSummaries(host.library);
    if (waiting === undefined) {
      throw new Error("Expected a waiting summary");
    }
    expect(rejectWaitingSummary(host, { summaryId: waiting.id, reason: "" })).toMatchObject({ ok: false });
    expect(rejectWaitingSummary(host, { summaryId: waiting.id, reason: "和原文不符" })).toEqual({ ok: true });
    expect(getSummary(host.library, waiting.id)).toMatchObject({ state: "rejected" });
    expect(rejectWaitingSummary(host, { summaryId: "nope", reason: "x" })).toMatchObject({ ok: false });
  });

  it("leaves out a summary whose paper is gone", async () => {
    const { host, withPdf } = setup();
    await new SummaryService(host, { readPages: () => Promise.resolve(pages), env: {}, run: proposeOne }).write(withPdf);
    expect(removePaper(host.library, withPdf)).toMatchObject({ ok: true });
    expect(listWaitingSummaries(host.library)).toEqual([]);
  });
});

describe("summary calls", () => {
  it("serves every summary channel, and the agent job call returns as soon as the task starts", async () => {
    const { host, withPdf } = setup();
    const served = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-summaries-")), mode: "off", store: undefined });
    const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
    const ipc: IpcHandle = { handle: (channel, listener) => handlers.set(channel, listener) };
    const service = new SummaryService(host, { readPages: () => Promise.resolve(pages), env: {}, run: proposeOne });
    serveSummaries(ipc, served, service);
    expect([...handlers.keys()].sort()).toEqual(Object.values(summaryChannels).sort());
    expect(handlers.get(summaryChannels.running)?.(null, null)).toBeNull();
    expect(() => handlers.get(summaryChannels.write)?.(null, "")).toThrow(TypeError);
    expect(() => handlers.get(summaryChannels.confirm)?.(null, { summaryId: "" })).toThrow(TypeError);

    const call = summarizeJobCall(service);
    expect(call.channel).toBe(agentJobChannels.summarize);
    expect(call.parse("")).toBeUndefined();
    const started = await call.run(served, withPdf);
    expect(started).toMatchObject({ ok: true });
  });
});
