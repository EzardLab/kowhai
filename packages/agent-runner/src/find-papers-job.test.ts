import { addMember, addPaper, listJobs, listPaperCandidates, listPapers, openLibrary, verifyPaperCandidate, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { FindPapersResult } from "./find-papers";
import { findPapersSummary, paperKeys, runFindPapersJob } from "./find-papers-job";
import { fakeLookup, findPapersStream } from "./testing/find-papers-fixtures";
import { fakeEnv, tempDir } from "./testing/fake-claude";

function setup(): { library: Library; member: Member } {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(++id)}`,
  });
  const member = addMember(library, { name: "Ezard", color: "#F2B705" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  const paper = addPaper(library, member.value.id, { csl: { type: "article-journal", title: "Sensor validation for reactor monitoring" }, doi: "10.5555/kowhai.synthetic.3" });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  return { library, member: member.value };
}

const replay = { workRoot: tempDir("work"), timeoutMs: 15_000, homeDir: tempDir("home"), env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: findPapersStream }) };

describe("runFindPapersJob", () => {
  it("proposes found papers with looked-up metadata and skips known, repeated and unresolved ones", async () => {
    const { library, member } = setup();
    const lookup = fakeLookup();
    const result = await runFindPapersJob(library, { ...replay, topic: "digital twins of heated test loops", maxPapers: 10, requestedBy: member.id, lookup });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.papers.map((report) => report.outcome.kind)).toEqual(["proposed", "proposed", "in-library", "duplicate", "not-resolved", "proposed", "not-resolved"]);
    expect(result.job).toMatchObject({
      kind: "find-papers",
      paperIds: [],
      topic: "digital twins of heated test loops",
      outcome: "succeeded",
      model: "claude-synthetic",
      sessionId: "7b21d0e4-synthetic-find-0001",
      summary: "7 found, 3 proposed, 2 already known, 2 could not be looked up",
    });
    expect(lookup.calls).toEqual(["doi:10.5555/kowhai.synthetic.1", "arxiv:2405.99901", "doi:10.5555/kowhai.synthetic.3", "doi:10.5555/kowhai.synthetic.404", "doi:10.5555/kowhai.synthetic.404b", "arxiv:2406.99902"]);

    const candidates = listPaperCandidates(library);
    expect(candidates).toHaveLength(3);
    expect(candidates.every((candidate) => candidate.state === "pending" && candidate.jobId === result.job.id)).toBe(true);
    expect(candidates[0]).toMatchObject({ doi: "10.5555/kowhai.synthetic.1", csl: { title: "A reduced-order digital twin of a heated test loop", DOI: "10.5555/kowhai.synthetic.1" }, reason: "Builds and validates a loop twin against plant data." });
    expect(candidates[2]).toMatchObject({ arxivId: "2406.99902", csl: { title: "Uncertainty in loop twins" } });
    expect(listPapers(library)).toHaveLength(1);

    const first = result.papers[0]?.outcome;
    if (first?.kind === "proposed") {
      expect(verifyPaperCandidate(library, first.candidate, member)).toMatchObject({ ok: true });
    }
    expect(listPapers(library)).toHaveLength(2);
  });

  it("does not propose a paper again while an earlier proposal is still pending", async () => {
    const { library, member } = setup();
    await runFindPapersJob(library, { ...replay, topic: "loop twins", requestedBy: member.id, lookup: fakeLookup() });
    const again = await runFindPapersJob(library, { ...replay, topic: "loop twins", requestedBy: member.id, lookup: fakeLookup() });
    expect(again.ok && again.papers.map((report) => report.outcome.kind)).toEqual(["already-pending", "already-pending", "in-library", "duplicate", "not-resolved", "already-pending", "not-resolved"]);
    expect(listPaperCandidates(library)).toHaveLength(3);
  });

  it("never stores metadata written by the agent", async () => {
    const { library, member } = setup();
    const lookup = { ...fakeLookup(), byDoi: () => Promise.resolve({ ok: false as const, error: "network", message: "offline" }), byArxivId: () => Promise.resolve({ ok: false as const, error: "network", message: "offline" }) };
    const result = await runFindPapersJob(library, { ...replay, topic: "loop twins", requestedBy: member.id, lookup });
    expect(result.ok && result.papers.filter((report) => report.outcome.kind === "proposed")).toEqual([]);
    expect(listPaperCandidates(library)).toEqual([]);
    expect(result.ok && result.job.summary).toBe("7 found, 0 proposed, 1 already known, 6 could not be looked up");
  });

  it("finishes the job as failed when the run fails", async () => {
    const { library, member } = setup();
    const failing = (): Promise<FindPapersResult> => Promise.resolve({ ok: false, error: { kind: "bad-papers", message: "papers: expected array" } });
    const started: string[] = [];
    const result = await runFindPapersJob(library, { topic: "loop twins", timeoutMs: 1_000, requestedBy: member.id, lookup: fakeLookup(), find: failing, onJobStarted: (jobId) => { started.push(jobId); } });
    expect(result.ok).toBe(false);
    expect(started).toEqual(listJobs(library).map((job) => job.id));
    expect(listJobs(library)[0]).toMatchObject({ kind: "find-papers", outcome: "failed", summary: "bad-papers: papers: expected array" });
  });

  it("finishes the job as cancelled when cancelled during look-ups", async () => {
    const { library, member } = setup();
    const controller = new AbortController();
    const lookup = fakeLookup();
    const cancelling = { ...lookup, byDoi: (doi: string) => { controller.abort(); return lookup.byDoi(doi); } };
    const result = await runFindPapersJob(library, { ...replay, topic: "loop twins", requestedBy: member.id, lookup: cancelling, signal: controller.signal });
    expect(result).toMatchObject({ ok: false, error: { kind: "cancelled" } });
    expect(listJobs(library)[0]).toMatchObject({ outcome: "cancelled" });
    expect(listPaperCandidates(library)).toEqual([]);
  });

  it("refuses a requester who is not a member", async () => {
    const { library } = setup();
    const result = await runFindPapersJob(library, { ...replay, topic: "loop twins", requestedBy: "nobody", lookup: fakeLookup() });
    expect(result).toMatchObject({ ok: false, job: undefined, error: { kind: "library" } });
  });
});

describe("paperKeys and findPapersSummary", () => {
  it("matches DOIs without case and arXiv ids without version", () => {
    expect(paperKeys({ doi: "10.5555/ABC", arxivId: "2405.99901v3" })).toEqual(["doi:10.5555/abc", "arxiv:2405.99901"]);
    expect(findPapersSummary([])).toBe("0 found, 0 proposed, 0 already known, 0 could not be looked up");
  });
});
