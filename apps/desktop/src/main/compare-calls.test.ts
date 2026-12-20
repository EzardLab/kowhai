import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CompareJobInput, CompareJobResult } from "@kowhai/agent-runner";
import { emptyQuestions } from "@kowhai/agent-runner";
import { addPaper, createComparison, ensureMember, finishJob, isPendingComparisonCell, listComparisonCells, openLibrary, proposeComparisonCells, rejectComparisonCell, removeComparison, startJob, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { agentJobChannels } from "../shared/agent-jobs";
import { comparisonChannels } from "../shared/comparisons";
import { compareFillCall, compareFillJobCall, CompareService, serveCompareFill, type CompareHost } from "./compare-calls";
import { JobScheduler, queueFullMessage } from "./job-scheduler";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;
const pdfBytes = new Uint8Array([37, 80, 68, 70]);
const pages = ["The flow is solved with OpenFOAM simpleFoam on a fine mesh."];

interface Setup {
  readonly host: CompareHost;
  readonly library: Library;
  readonly tableId: string;
  readonly papers: readonly [string, string, string];
  readonly noPdf: string;
  readonly questions: readonly string[];
}

function setup(questions: readonly string[] = ["Which solver?", "How many sensors?"]): Setup {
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
  const papers = [add("Deck twin", "a".repeat(64)), add("Plume model", "a".repeat(64)), add("Sensor layout", "a".repeat(64))] as const;
  const noPdf = add("Only a reference");
  const table = createComparison(library, owner.id, { name: "Gas twins", paperIds: [...papers, noPdf], questions: [...questions] });
  if (!table.ok) {
    throw new Error(table.message);
  }
  return {
    host: { library, owner: () => member.value, readPaperFile: () => Promise.resolve(pdfBytes) },
    library,
    tableId: table.value.id,
    papers,
    noPdf,
    questions: table.value.questions.map((question) => question.id),
  };
}

interface Gate {
  readonly open: () => void;
  readonly wait: Promise<void>;
}

function gate(): Gate {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, wait };
}

function answerAll(gates: Map<string, Gate> = new Map(), seen: CompareJobInput[] = []) {
  return async (library: Library, input: CompareJobInput): Promise<CompareJobResult> => {
    seen.push(input);
    const job = startJob(library, input.requestedBy, { kind: "compare", paperIds: [input.paperId], topic: input.tableName });
    if (!job.ok) {
      throw new Error(job.message);
    }
    input.onJobStarted?.(job.value.id);
    const waiting = gates.get(input.paperId);
    if (waiting !== undefined) {
      await Promise.race([waiting.wait, new Promise((resolve) => input.signal?.addEventListener("abort", resolve))]);
    }
    if (input.signal?.aborted === true) {
      const ended = finishJob(library, job.value.id, { outcome: "cancelled" });
      return { ok: false, job: ended.ok ? ended.value : job.value, error: { kind: "cancelled" } };
    }
    const cells = proposeComparisonCells(library, {
      jobId: job.value.id,
      comparisonId: input.comparisonId,
      cells: input.questions.map((question) => ({ paperId: input.paperId, questionId: question.id, text: "simpleFoam", page: 0, quote: { exact: "simpleFoam", prefix: "", suffix: "" }, quoteCheck: "matched" as const })),
    });
    if (!cells.ok) {
      throw new Error(cells.message);
    }
    const ended = finishJob(library, job.value.id, { outcome: "succeeded" });
    return { ok: true, job: ended.ok ? ended.value : job.value, cells: cells.value, dropped: 1, answeredMeanwhile: 0 };
  };
}

function service(host: CompareHost, run = answerAll(), scheduler = new JobScheduler()): CompareService {
  return new CompareService(host, { readPages: () => Promise.resolve(pages), env: { KOWHAI_CLAUDE_PATH: "/fake/claude" }, run }, scheduler);
}

describe("CompareService", () => {
  it("fills every empty cell of the table in one queued job, leaves the cells pending and says why a paper was skipped", async () => {
    const { host, library, tableId, papers, noPdf, questions } = setup();
    const seen: CompareJobInput[] = [];
    const compare = service(host, answerAll(new Map(), seen));
    const report = await compare.fill({ comparisonId: tableId });
    expect(report).toEqual({ ok: true, comparisonId: tableId, filled: 6, dropped: 3, skipped: [{ paperId: noPdf, reason: "no-pdf", message: "這篇論文沒有 PDF，AI 沒有內容可讀。" }] });
    expect(seen.map((input) => input.paperId)).toEqual([...papers]);
    expect(seen[0]).toMatchObject({ tableName: "Gas twins", pages, claudePath: "/fake/claude", requestedBy: owner.id });
    expect(seen[0]?.questions.map((question) => question.id)).toEqual(questions);
    const cells = listComparisonCells(library, { comparisonId: tableId });
    expect(cells).toHaveLength(6);
    expect(cells.every((cell) => cell.state === "pending")).toBe(true);
  });

  it("asks only the questions a paper has no answer for yet, and skips a full row", async () => {
    const { host, library, tableId, papers, questions } = setup();
    const seen: CompareJobInput[] = [];
    const compare = service(host, answerAll(new Map(), seen));
    await compare.fill({ comparisonId: tableId, paperId: papers[0] });
    expect(compare.submit({ comparisonId: tableId, paperId: papers[0] })).toMatchObject({ ok: false, reason: "full" });
    const comparison = { id: tableId, paperIds: [...papers], questions: questions.map((id) => ({ id, text: "q", addedBy: owner.id, addedAt: "" })), name: "", createdBy: owner.id, createdAt: "" };
    expect(emptyQuestions(library, comparison, papers[0])).toEqual([]);
    expect(emptyQuestions(library, comparison, papers[1]).map((question) => question.id)).toEqual(questions);
    seen.length = 0;
    await compare.fill({ comparisonId: tableId });
    expect(seen.map((input) => input.paperId)).toEqual([papers[1], papers[2]]);
  });

  it("refuses a table with no questions, a paper with no PDF, a paper not in the table and an unknown table", () => {
    const empty = setup([]);
    expect(service(empty.host).submit({ comparisonId: empty.tableId })).toMatchObject({ ok: false, reason: "no-questions" });
    const { host, tableId, noPdf } = setup();
    const compare = service(host);
    expect(compare.submit({ comparisonId: tableId, paperId: noPdf })).toMatchObject({ ok: false, reason: "no-pdf", message: "這篇論文沒有 PDF，AI 沒有內容可讀。" });
    expect(compare.submit({ comparisonId: tableId, paperId: "nope" })).toMatchObject({ ok: false, reason: "unknown" });
    expect(compare.submit({ comparisonId: "nope" })).toMatchObject({ ok: false, reason: "unknown" });
  });

  it("joins a running fill instead of starting a second one, for the table and for a row it has not reached", async () => {
    const { host, tableId, papers } = setup();
    const first = gate();
    const seen: CompareJobInput[] = [];
    const compare = service(host, answerAll(new Map([[papers[0], first]]), seen));
    const job = compare.submit({ comparisonId: tableId });
    if ("ok" in job) {
      throw new Error("the fill was not queued");
    }
    expect(compare.submit({ comparisonId: tableId })).toMatchObject({ id: job.id, joined: true });
    expect(compare.submit({ comparisonId: tableId, paperId: papers[2] })).toMatchObject({ id: job.id, joined: true });
    expect(compare.filling).toEqual([{ taskId: job.id, comparisonId: tableId, state: "running" }]);
    first.open();
    await job.result;
    expect(seen.map((input) => input.paperId)).toEqual([...papers]);
    expect(compare.filling).toEqual([]);
  });

  it("skips a row another fill is already filling", async () => {
    const { host, tableId, papers } = setup();
    const row = gate();
    const seen: CompareJobInput[] = [];
    const compare = service(host, answerAll(new Map([[papers[1], row]]), seen));
    const rowJob = compare.submit({ comparisonId: tableId, paperId: papers[1] });
    if ("ok" in rowJob) {
      throw new Error("the row fill was not queued");
    }
    const tableJob = compare.submit({ comparisonId: tableId });
    if ("ok" in tableJob) {
      throw new Error("the table fill was not queued");
    }
    expect(tableJob.joined).toBe(false);
    expect(compare.filling.map((fill) => fill.paperId ?? "table")).toEqual([papers[1], "table"]);
    const report = await tableJob.result;
    expect(report).toMatchObject({ ok: true, skipped: [{ paperId: papers[1], reason: "busy" }, { reason: "no-pdf" }] });
    row.open();
    await rowJob.result;
    expect(seen.map((input) => input.paperId)).toEqual([papers[1], papers[0], papers[2]]);
  });

  it("takes one place in the shared queue for a whole table, and is refused with the queue-full message when the queue is full", async () => {
    const one = setup();
    const two = setup();
    const three = setup();
    const scheduler = new JobScheduler({ limit: 1, queueLimit: 1 });
    const hold = gate();
    const gates = new Map([...one.papers, ...two.papers, ...three.papers].map((paperId) => [paperId, hold]));
    const first = service(one.host, answerAll(gates), scheduler).submit({ comparisonId: one.tableId });
    const second = service(two.host, answerAll(gates), scheduler).submit({ comparisonId: two.tableId });
    expect("ok" in first || "ok" in second).toBe(false);
    expect(scheduler.active.map((job) => [job.kind, job.state])).toEqual([
      ["compare", "running"],
      ["compare", "queued"],
    ]);
    const refused = service(three.host, answerAll(gates), scheduler).submit({ comparisonId: three.tableId });
    if ("ok" in refused) {
      throw new Error("the scheduler, not the service, refuses a full queue");
    }
    expect(refused.id).toBe("");
    expect(await refused.result).toEqual({ ok: false, comparisonId: three.tableId, reason: "not-queued", message: queueFullMessage(1) });
    expect(scheduler.active).toHaveLength(2);
    scheduler.stopAll();
    hold.open();
  });

  it("stops the walk when the fill is stopped from 任務, keeping what was already proposed", async () => {
    const { host, library, tableId, papers } = setup();
    const second = gate();
    const seen: CompareJobInput[] = [];
    const scheduler = new JobScheduler();
    const compare = service(host, answerAll(new Map([[papers[1], second]]), seen), scheduler);
    const job = compare.submit({ comparisonId: tableId });
    if ("ok" in job) {
      throw new Error("the fill was not queued");
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    const running = scheduler.runningJobs[0];
    expect(running).toBeDefined();
    expect(scheduler.cancel(running ?? "")).toBe(true);
    expect(await job.result).toEqual({ ok: false, comparisonId: tableId, reason: "cancelled", message: "已停止填寫比較表。" });
    expect(seen.map((input) => input.paperId)).toEqual([papers[0], papers[1]]);
    expect(listComparisonCells(library, { comparisonId: tableId }).map((cell) => cell.paperId)).toEqual([papers[0], papers[0]]);
  });

  it("stops the walk when Claude Code is missing instead of failing every paper", async () => {
    const { host, tableId } = setup();
    let runs = 0;
    const missing = (library: Library, input: CompareJobInput): Promise<CompareJobResult> => {
      runs += 1;
      const job = startJob(library, input.requestedBy, { kind: "compare", paperIds: [input.paperId] });
      if (job.ok) {
        input.onJobStarted?.(job.value.id);
      }
      return Promise.resolve({ ok: false, job: undefined, error: { kind: "not-installed", searched: ["claude"] } });
    };
    expect(await service(host, missing).fill({ comparisonId: tableId })).toMatchObject({ ok: false, reason: "not-installed", message: "找不到 Claude Code。請先安裝並登入 Claude Code。" });
    expect(runs).toBe(1);
  });
});

describe("CompareService while the table changes", () => {
  it("lets a row request join the table fill for the paper it is filling now, even when that row was full at submit", async () => {
    const { host, library, tableId, papers } = setup();
    await service(host).fill({ comparisonId: tableId, paperId: papers[1] });
    const first = gate();
    const second = gate();
    const seen: CompareJobInput[] = [];
    const compare = service(host, answerAll(new Map([[papers[0], first], [papers[1], second]]), seen));
    const job = compare.submit({ comparisonId: tableId });
    if ("ok" in job) {
      throw new Error("the fill was not queued");
    }
    for (const cell of listComparisonCells(library, { comparisonId: tableId, paperId: papers[1] })) {
      if (isPendingComparisonCell(cell)) {
        rejectComparisonCell(library, cell, host.owner(), "wrong");
      }
    }
    first.open();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen.map((input) => input.paperId)).toEqual([papers[0], papers[1]]);
    expect(compare.submit({ comparisonId: tableId, paperId: papers[1] })).toMatchObject({ id: job.id, joined: true });
    second.open();
    await job.result;
    expect(seen.map((input) => input.paperId)).toEqual([papers[0], papers[1], papers[2]]);
  });

  it("ends the walk after Claude fails twice in a row instead of failing every paper", async () => {
    const { host, tableId } = setup();
    let runs = 0;
    const loggedOut = (library: Library, input: CompareJobInput): Promise<CompareJobResult> => {
      runs += 1;
      const job = startJob(library, input.requestedBy, { kind: "compare", paperIds: [input.paperId] });
      if (job.ok) {
        input.onJobStarted?.(job.value.id);
      }
      return Promise.resolve({ ok: false, job: undefined, error: { kind: "claude-error", message: "Not logged in", sessionId: "s", exitCode: 1 } });
    };
    expect(await service(host, loggedOut).fill({ comparisonId: tableId })).toEqual({ ok: false, comparisonId: tableId, reason: "claude-error", message: "Claude Code 回報錯誤：Not logged in" });
    expect(runs).toBe(2);
  });

  it("says the table was deleted when it goes while the fill waits in line", async () => {
    const one = setup();
    const two = setup();
    const scheduler = new JobScheduler({ limit: 1 });
    const hold = gate();
    const running = service(one.host, answerAll(new Map(one.papers.map((paperId) => [paperId, hold]))), scheduler).submit({ comparisonId: one.tableId });
    const waiting = service(two.host, answerAll(), scheduler).submit({ comparisonId: two.tableId });
    if ("ok" in running || "ok" in waiting) {
      throw new Error("both fills should be queued");
    }
    expect(removeComparison(two.library, two.tableId).ok).toBe(true);
    hold.open();
    await running.result;
    expect(await waiting.result).toEqual({ ok: false, comparisonId: two.tableId, reason: "unknown", message: "比較表已經被刪掉了。" });
  });
});

describe("compareFillCall", () => {
  it("answers with the task, or its place in line when the shared queue is busy", async () => {
    const served = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-compare-")), mode: "off", store: undefined });
    const { host, tableId, papers } = setup();
    const scheduler = new JobScheduler({ limit: 1 });
    const hold = gate();
    const compare = service(host, answerAll(new Map(papers.map((paperId) => [paperId, hold]))), scheduler);
    const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
    const ipc: IpcHandle = { handle: (channel, listener) => handlers.set(channel, listener) };
    serveCompareFill(ipc, served, compare);
    expect([...handlers.keys()].sort()).toEqual([comparisonChannels.fill, comparisonChannels.filling].sort());
    expect(() => handlers.get(comparisonChannels.fill)?.(null, { comparisonId: "" })).toThrow(TypeError);
    const call = compareFillCall(compare);
    expect(call.channel).toBe(comparisonChannels.fill);
    expect(compareFillJobCall(compare).channel).toBe(agentJobChannels.compareFill);
    expect(call.parse({ comparisonId: tableId, paperId: papers[0] })).toEqual({ comparisonId: tableId, paperId: papers[0] });
    expect(call.parse({ comparisonId: 3 })).toBeUndefined();
    const started = await call.run(served, { comparisonId: tableId, paperId: papers[0] });
    expect(started).toMatchObject({ ok: true });
    expect(await call.run(served, { comparisonId: tableId, paperId: papers[1] })).toMatchObject({ ok: true, place: 1 });
    expect(await call.run(served, { comparisonId: tableId, paperId: "nope" })).toEqual({ ok: false, message: "這篇論文不在比較表裡。" });
    scheduler.stopAll();
    hold.open();
    await served.close();
  });
});
