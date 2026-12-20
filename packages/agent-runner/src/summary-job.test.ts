import { addMember, addPaper, listJobs, listSummaries, openLibrary, verifySummary, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { WriteSummaryResult } from "./summary";
import { runSummaryJob, summaryJobLine } from "./summary-job";

function setup(): { library: Library; member: Member; paperId: string } {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(++id)}`,
  });
  const member = addMember(library, { name: "Ezard", color: "#F2B705" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  const paper = addPaper(library, member.value.id, { csl: { type: "article-journal", title: "Loop twin" } });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  return { library, member: member.value, paperId: paper.value.id };
}

const pages = ["The twin predicted the outlet temperature within 0.4 K.", "A pump trip raised the error to 3.1 K."];
const run = { ok: true as const, text: "", structured: undefined, sessionId: "session-1", numTurns: 2, durationMs: 10, costUsd: 0, claudePath: "claude" };

function written(sentences: readonly { text: string; page: number; quote: string }[]): () => Promise<WriteSummaryResult> {
  return () =>
    Promise.resolve({
      ok: true,
      run,
      sentences: sentences.map((sentence) => {
        const page = pages.findIndex((text) => text.includes(sentence.quote)) + 1;
        return { ...sentence, check: page === 0 ? { kind: "not-found" as const, claimedPage: sentence.page } : { kind: "matched" as const, page, start: 0, end: 1 } };
      }),
    });
}

describe("runSummaryJob", () => {
  it("stores the sentences whose quotes were found as one pending summary and finishes the job", async () => {
    const { library, member, paperId } = setup();
    const write = written([
      { text: "The twin is accurate.", page: 1, quote: "within 0.4 K" },
      { text: "A pump trip hurts it.", page: 2, quote: "raised the error to 3.1 K" },
      { text: "It needs no sensors.", page: 2, quote: "Words this paper never had." },
    ]);
    const started: string[] = [];
    const result = await runSummaryJob(library, { paperId, requestedBy: member.id, title: "Loop twin", pages, timeoutMs: 1, write, onJobStarted: (jobId) => { started.push(jobId); } });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.summary).toMatchObject({ state: "pending", paperId, text: "The twin is accurate. A pump trip hurts it." });
    expect(result.dropped).toBe(1);
    expect(result.job).toMatchObject({ kind: "summarize", paperIds: [paperId], outcome: "succeeded", sessionId: "session-1", summary: "2 sentences, 1 left out: its quote is not in the paper" });
    expect(started).toEqual([result.job.id]);
    expect(listSummaries(library, { paperId })).toHaveLength(1);
    expect(verifySummary(library, result.summary, member)).toMatchObject({ ok: true, value: { state: "verified" } });
  });

  it("fails and stores nothing when no sentence has a quote from the paper", async () => {
    const { library, member, paperId } = setup();
    const write = written([{ text: "Made up.", page: 1, quote: "Words this paper never had." }]);
    const result = await runSummaryJob(library, { paperId, requestedBy: member.id, title: "Loop twin", pages, timeoutMs: 1, write });
    expect(result).toMatchObject({ ok: false, error: { kind: "no-support" }, job: { outcome: "failed", summary: "no-support" } });
    expect(listSummaries(library)).toEqual([]);
  });

  it("finishes the job as failed or cancelled when the run does not succeed", async () => {
    const { library, member, paperId } = setup();
    const failing = (): Promise<WriteSummaryResult> => Promise.resolve({ ok: false, error: { kind: "claude-error", message: "Not logged in", sessionId: "s", exitCode: 1 } });
    expect(await runSummaryJob(library, { paperId, requestedBy: member.id, title: "t", pages, timeoutMs: 1, write: failing })).toMatchObject({
      ok: false,
      job: { outcome: "failed", summary: "claude-error: Not logged in", sessionId: "s" },
    });
    const cancelled = (): Promise<WriteSummaryResult> => Promise.resolve({ ok: false, error: { kind: "cancelled" } });
    expect(await runSummaryJob(library, { paperId, requestedBy: member.id, title: "t", pages, timeoutMs: 1, write: cancelled })).toMatchObject({ ok: false, job: { outcome: "cancelled" } });
    expect(listSummaries(library)).toEqual([]);
  });

  it("starts no job for an unknown paper", async () => {
    const { library, member } = setup();
    const write = (): Promise<WriteSummaryResult> => Promise.reject(new Error("must not run"));
    expect(await runSummaryJob(library, { paperId: "nope", requestedBy: member.id, title: "t", pages, timeoutMs: 1, write })).toMatchObject({ ok: false, job: undefined, error: { kind: "library", code: "paper-not-found" } });
    expect(listJobs(library)).toEqual([]);
  });
});

describe("summaryJobLine", () => {
  it("says how many sentences were kept and left out", () => {
    expect(summaryJobLine(3, 0)).toBe("3 sentences, 0 left out: its quote is not in the paper");
    expect(summaryJobLine(1, 2)).toBe("1 sentence, 2 left out: its quote is not in the paper");
  });
});
