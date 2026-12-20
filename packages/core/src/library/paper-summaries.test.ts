import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addMember,
  addPaper,
  currentSummary,
  finishJob,
  getSummary,
  isPendingSummary,
  listSummaries,
  proposeSummary,
  rejectSummary,
  removePaper,
  restoreLibrary,
  startJob,
  verifySummary,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Member, Result } from "./types";

function testLibrary(prefix = "a"): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function seeded(): { library: Library; member: Member; paper: string; job: string } {
  const library = testLibrary();
  const member = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const paper = value(addPaper(library, member.id, { csl: { type: "article", title: "Wind over Huldra" } })).id;
  const job = value(startJob(library, member.id, { kind: "summarize", paperIds: [paper] })).id;
  return { library, member, paper, job };
}

function copyTo(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc));
}

describe("a paper's AI summary", () => {
  it("comes from an agent as pending and is not the paper's summary yet", () => {
    const { library, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "  Gas spreads downwind.  " }));
    expect(summary).toMatchObject({ paperId: paper, jobId: job, text: "Gas spreads downwind.", state: "pending" });
    expect(getSummary(library, summary.id)).toEqual(summary);
    expect(listSummaries(library, { paperId: paper, state: "pending" })).toEqual([summary]);
    expect(currentSummary(library, paper)).toBeUndefined();
  });

  it("becomes the paper's summary when a member confirms it, keeping the agent's text when edited", () => {
    const { library, member, paper, job } = seeded();
    value(proposeSummary(library, { jobId: job, paperId: paper, text: "Gas spreads downwind." }));
    const [summary] = listSummaries(library, { paperId: paper });
    if (summary === undefined || !isPendingSummary(summary)) {
      throw new Error("A new summary should be pending");
    }
    const confirmed = value(verifySummary(library, summary, member, { text: "Gas spreads downwind in steady wind." }));
    expect(confirmed).toMatchObject({ state: "verified", verifiedBy: member.id, text: "Gas spreads downwind in steady wind.", originalText: "Gas spreads downwind." });
    expect(getSummary(library, summary.id)).toEqual(confirmed);
    expect(currentSummary(library, paper)).toEqual(confirmed);
  });

  it("keeps no original text when confirmed unchanged", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Short." }));
    const confirmed = value(verifySummary(library, summary, member));
    expect(confirmed).not.toHaveProperty("originalText");
  });

  it("can be rejected with a reason, and is then not the paper's summary", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Wrong." }));
    const rejected = value(rejectSummary(library, summary, member, "Not what the paper says"));
    expect(rejected).toMatchObject({ state: "rejected", rejectedBy: member.id, rejectionReason: "Not what the paper says" });
    expect(currentSummary(library, paper)).toBeUndefined();
    expect(rejectSummary(library, summary, member, "  ")).toMatchObject({ ok: false });
  });

  it("is reviewed once", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Once." }));
    value(verifySummary(library, summary, member));
    expect(verifySummary(library, summary, member)).toMatchObject({ ok: false, error: "already-reviewed" });
    expect(rejectSummary(library, summary, member, "Too late")).toMatchObject({ ok: false, error: "already-reviewed" });
  });

  it("the newest confirmed summary is the paper's summary", () => {
    const { library, member, paper, job } = seeded();
    const first = value(proposeSummary(library, { jobId: job, paperId: paper, text: "First." }));
    const second = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Second." }));
    value(verifySummary(library, second, member));
    const later = value(verifySummary(library, first, member));
    expect(currentSummary(library, paper)).toEqual(later);
  });

  it("refuses an empty text, an unknown or finished job, an unknown paper or member, and an empty edit, writing nothing", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Fine." }));
    const before = Y.encodeStateVector(library.doc);
    expect(proposeSummary(library, { jobId: job, paperId: paper, text: "   " })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(proposeSummary(library, { jobId: job, paperId: paper, text: "x".repeat(20001) })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(proposeSummary(library, { jobId: "missing", paperId: paper, text: "x" })).toMatchObject({ ok: false, error: "job-not-found" });
    expect(proposeSummary(library, { jobId: job, paperId: "missing", text: "x" })).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(verifySummary(library, summary, member, { text: "  " })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(verifySummary(library, summary, { ...member, id: "nobody" })).toMatchObject({ ok: false, error: "member-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
    value(finishJob(library, job, { outcome: "succeeded" }));
    expect(proposeSummary(library, { jobId: job, paperId: paper, text: "Late." })).toMatchObject({ ok: false, error: "job-finished" });
  });

  it("skips a stored summary it cannot read and one whose review is not a known state", () => {
    const { library, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Fine." }));
    const stored = library.doc.getMap("paperSummaries").get(summary.id);
    if (!(stored instanceof Y.Map)) {
      throw new Error("The summary is not stored as a map");
    }
    stored.set("review", { state: "verified" });
    expect(getSummary(library, summary.id)).toBeUndefined();
    expect(listSummaries(library)).toEqual([]);
    expect(currentSummary(library, paper)).toBeUndefined();
  });

  it("goes with a removed paper and comes back with a restored version", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Kept." }));
    const confirmed = value(verifySummary(library, summary, member));
    const version = testLibrary("v");
    copyTo(library, version);
    value(removePaper(library, paper));
    expect(listSummaries(library)).toEqual([]);
    value(restoreLibrary(library, version));
    expect(currentSummary(library, paper)).toEqual(confirmed);
  });

  it("two devices reviewing the same summary offline end with the same one review", () => {
    const { library, member, paper, job } = seeded();
    const summary = value(proposeSummary(library, { jobId: job, paperId: paper, text: "Either." }));
    const device = testLibrary("b");
    copyTo(library, device);
    value(verifySummary(library, summary, member));
    value(rejectSummary(device, summary, member, "No"));
    copyTo(library, device);
    copyTo(device, library);
    expect(getSummary(device, summary.id)).toEqual(getSummary(library, summary.id));
    expect(["verified", "rejected"]).toContain(getSummary(library, summary.id)?.state);
  });
});
