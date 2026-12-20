import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ClaimsJobInput, ClaimsJobResult } from "@kowhai/agent-runner";
import { addPaper, ensureMember, listClaims, openLibrary, proposeClaims, startJob, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { claimsChannels, isExtractClaimsReport, isRunningPaper, parsePaperId } from "../shared/claims";
import { claimsFailureMessage, ClaimsService, serveClaims, type ClaimsHost } from "./claims-calls";
import { JobScheduler } from "./job-scheduler";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;
const pdfBytes = new Uint8Array([37, 80, 68, 70]);
const pages = ["The twin reproduced the outlet temperature within 0.4 K.", "A full transient takes 1.8 s."];

interface Setup {
  readonly host: ClaimsHost;
  readonly withPdf: string;
  readonly referenceOnly: string;
  readonly missingFile: string;
}

function setup(): Setup {
  let id = 0;
  let second = 0;
  const library: Library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 18, 9, 0, (second += 1))).toISOString(),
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

function proposeTwo(library: Library, input: ClaimsJobInput): Promise<ClaimsJobResult> {
  const job = startJob(library, input.requestedBy, { kind: "extract-claims", paperIds: [input.paperId] });
  if (!job.ok) {
    throw new Error(job.message);
  }
  const proposed = proposeClaims(library, {
    jobId: job.value.id,
    paperId: input.paperId,
    claims: [
      { text: "Within 0.4 K", page: 0, quote: { exact: "within 0.4 K", prefix: "", suffix: "" }, quoteCheck: "matched" },
      { text: "Replaces protection", page: 1, quote: { exact: "replace the protection system", prefix: "", suffix: "" }, quoteCheck: "not-found" },
    ],
  });
  if (!proposed.ok) {
    throw new Error(proposed.message);
  }
  const [first, second] = proposed.value;
  if (first === undefined || second === undefined) {
    throw new Error("Expected two claims");
  }
  return Promise.resolve({
    ok: true,
    job: job.value,
    claims: [
      { claim: first, check: { kind: "matched", page: 1, start: 0, end: 1 } },
      { claim: second, check: { kind: "not-found", claimedPage: 2 } },
    ],
  });
}

describe("ClaimsService", () => {
  it("reads the paper's stored PDF, runs the claims job on its pages and reports how many claims wait", async () => {
    const { host, withPdf } = setup();
    const seen: ClaimsJobInput[] = [];
    const read: Uint8Array[] = [];
    const service = new ClaimsService(host, {
      readPages: (bytes) => {
        read.push(bytes);
        return Promise.resolve(pages);
      },
      env: { KOWHAI_CLAUDE_PATH: "/fake/claude" },
      run: (library, input) => {
        seen.push(input);
        return proposeTwo(library, input);
      },
    });
    const report = await service.extract(withPdf);
    expect(report).toEqual({ ok: true, paperId: withPdf, proposed: 2, flagged: 1 });
    expect(read).toEqual([pdfBytes]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ paperId: withPdf, requestedBy: owner.id, title: "A reduced-order digital twin", pages, claudePath: "/fake/claude" });
    expect(listClaims(host.library, { paperId: withPdf })).toHaveLength(2);
    expect(service.running).toBeNull();
  });

  it("does not start Claude Code for a paper with no PDF, a PDF not on this computer, or an unknown paper", async () => {
    const { host, referenceOnly, missingFile } = setup();
    let runs = 0;
    const service = new ClaimsService(host, {
      readPages: () => Promise.resolve(pages),
      env: {},
      run: (library, input) => {
        runs += 1;
        return proposeTwo(library, input);
      },
    });
    expect(await service.extract(referenceOnly)).toMatchObject({ ok: false, reason: "no-pdf" });
    expect(await service.extract(missingFile)).toMatchObject({ ok: false, reason: "not-here" });
    expect(await service.extract("nobody")).toMatchObject({ ok: false, reason: "unknown" });
    expect(runs).toBe(0);
  });

  it("reports a PDF it cannot read without starting Claude Code", async () => {
    const { host, withPdf } = setup();
    let runs = 0;
    const service = new ClaimsService(host, {
      readPages: () => Promise.reject(new Error("它有密碼保護")),
      env: {},
      run: (library, input) => {
        runs += 1;
        return proposeTwo(library, input);
      },
    });
    expect(await service.extract(withPdf)).toEqual({ ok: false, paperId: withPdf, reason: "unreadable", message: "讀不了這份 PDF：它有密碼保護" });
    expect(runs).toBe(0);
  });

  it("runs papers side by side, joins a second ask for the same paper, and stops each on its own", async () => {
    const { host, withPdf, missingFile } = setup();
    const signals: AbortSignal[] = [];
    const service = new ClaimsService(host, {
      readPages: () => Promise.resolve(pages),
      env: {},
      run: (_library, input) => {
        const signal = input.signal;
        if (signal !== undefined) {
          signals.push(signal);
        }
        return new Promise((done) => {
          signal?.addEventListener("abort", () => {
            done({ ok: false, job: undefined, error: { kind: "cancelled" } });
          });
        });
      },
    });
    expect(service.cancel()).toBe(false);
    const first = service.submit(withPdf);
    if ("ok" in first) {
      throw new Error("the paper has a PDF");
    }
    await expect.poll(() => signals.length).toBe(1);
    expect(service.running).toBe(withPdf);
    expect(service.submit(withPdf)).toMatchObject({ id: first.id, joined: true });
    expect(await service.extract(missingFile)).toMatchObject({ ok: false, reason: "not-here" });
    expect(service.scheduler.cancel(first.id)).toBe(true);
    expect(await first.result).toEqual({ ok: false, paperId: withPdf, reason: "cancelled", message: "已停止擷取論點。" });
    expect(service.running).toBeNull();
  });

  it("waits in the queue when every slot is taken, and a stopped queued paper never starts", async () => {
    const { host, withPdf } = setup();
    let runs = 0;
    const scheduler = new JobScheduler({ limit: 1 });
    const blocker = scheduler.lane<string>().submit({ kind: "find-papers", key: "t", subject: "t", stopped: () => "stopped", run: () => new Promise(() => undefined) });
    const service = new ClaimsService(host, { readPages: () => Promise.resolve(pages), env: {}, run: (library, input) => { runs += 1; return proposeTwo(library, input); } }, scheduler);
    const queued = service.submit(withPdf);
    if ("ok" in queued) {
      throw new Error("the paper has a PDF");
    }
    expect(scheduler.place(queued.id)).toBe(1);
    expect(scheduler.active.map((job) => [job.kind, job.state, job.paperId])).toEqual([
      ["find-papers", "running", undefined],
      ["extract-claims", "queued", withPdf],
    ]);
    expect(service.cancel()).toBe(true);
    expect(await queued.result).toMatchObject({ ok: false, reason: "cancelled" });
    expect(runs).toBe(0);
    expect(scheduler.place(blocker.id)).toBeUndefined();
  });

  it("explains each way the job can fail in words a reader understands", () => {
    expect(claimsFailureMessage({ kind: "not-installed", searched: [] })).toContain("找不到 Claude Code");
    expect(claimsFailureMessage({ kind: "timeout", timeoutMs: 15 * 60_000 })).toBe("超過 15 分鐘沒有完成，已停止。");
    expect(claimsFailureMessage({ kind: "no-text" })).toContain("掃描檔");
    expect(claimsFailureMessage({ kind: "bad-claims", message: "x" })).toContain("沒有存任何論點");
    expect(claimsFailureMessage({ kind: "library", code: "paper-not-found", message: "gone" })).toBe("無法存進書庫：gone");
  });
});

describe("claims bridge", () => {
  it("accepts only well-formed reports and paper ids", () => {
    expect(isExtractClaimsReport({ ok: true, paperId: "p", proposed: 3, flagged: 0 })).toBe(true);
    expect(isExtractClaimsReport({ ok: false, paperId: "p", reason: "busy", message: "m" })).toBe(true);
    expect(isExtractClaimsReport({ ok: true, paperId: "p", proposed: -1, flagged: 0 })).toBe(false);
    expect(isExtractClaimsReport({ ok: true, proposed: 1, flagged: 0 })).toBe(false);
    expect(isExtractClaimsReport({ ok: false, paperId: "p", reason: "busy" })).toBe(false);
    expect(isRunningPaper(null)).toBe(true);
    expect(isRunningPaper("p")).toBe(true);
    expect(isRunningPaper("")).toBe(false);
    expect(parsePaperId("p")).toBe("p");
    expect(parsePaperId("")).toBeUndefined();
    expect(parsePaperId(3)).toBeUndefined();
  });

  it("serves extract, cancel and running on their channels and refuses a bad paper id", async () => {
    const { host, withPdf } = setup();
    const served = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-claims-")), mode: "off", store: undefined });
    const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
    const ipc: IpcHandle = { handle: (channel, listener) => handlers.set(channel, listener) };
    const service = new ClaimsService(host, { readPages: () => Promise.resolve(pages), env: {}, run: proposeTwo });
    serveClaims(ipc, served, service);
    expect([...handlers.keys()].sort()).toEqual(Object.values(claimsChannels).sort());
    expect(await handlers.get(claimsChannels.extract)?.(null, withPdf)).toMatchObject({ ok: true, proposed: 2 });
    expect(handlers.get(claimsChannels.running)?.(null, null)).toBeNull();
    expect(handlers.get(claimsChannels.cancel)?.(null, null)).toBe(false);
    expect(() => handlers.get(claimsChannels.extract)?.(null, "")).toThrow(TypeError);
  });
});
