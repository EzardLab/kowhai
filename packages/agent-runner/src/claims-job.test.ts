import { addMember, addPaper, listClaims, listJobs, openLibrary, verifyClaim, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { ExtractClaimsResult } from "./claims";
import { runClaimsJob, toProposedClaim } from "./claims-job";
import { loadClaimsFixture } from "./testing/claims-fixtures";
import { fakeEnv, tempDir } from "./testing/fake-claude";

function setup(): { library: Library; member: Member; paperId: string } {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 13, 0, 0, tick++)).toISOString(),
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

describe("runClaimsJob", () => {
  it("turns a replayed run into pending claims and a finished job", async () => {
    const fixture = loadClaimsFixture("synthetic-loop-twin");
    const { library, member, paperId } = setup();
    const result = await runClaimsJob(library, {
      paperId,
      requestedBy: member.id,
      title: fixture.title,
      pages: fixture.pages,
      workRoot: tempDir("work"),
      timeoutMs: 15_000,
      homeDir: tempDir("home"),
      env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: fixture.streamFile }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.claims.map((item) => item.check.kind)).toEqual(fixture.expected.kinds);
    expect(result.claims.map((item) => item.claim.quoteCheck)).toEqual(fixture.expected.kinds);
    expect(result.job).toMatchObject({ kind: "extract-claims", paperIds: [paperId], outcome: "succeeded", model: "claude-synthetic", sessionId: "3f9c2e1a-synthetic-0001", summary: "7 claims, 3 quotes not matched on their page" });

    const stored = listClaims(library);
    expect(stored).toHaveLength(7);
    expect(stored.every((claim) => claim.state === "pending" && claim.jobId === result.job.id)).toBe(true);
    const first = result.claims[0];
    expect(first?.claim.page).toBe(1);
    expect(first?.claim.quote.exact).toBe("The twin reproduced the outlet tempera-\nture within 0.4 K over 1,200 hours of loop data.");
    expect(first?.claim.quote.prefix.endsWith("3. Results\n")).toBe(true);
    const wrongPage = result.claims[4];
    expect(wrongPage?.claim.page).toBe(2);

    if (first !== undefined) {
      expect(verifyClaim(library, first.claim, member)).toMatchObject({ ok: true, value: { state: "verified" } });
    }
  });

  it("finishes the job as failed when claude fails, and adds no claims", async () => {
    const { library, member, paperId } = setup();
    const result = await runClaimsJob(library, {
      paperId,
      requestedBy: member.id,
      title: "t",
      pages: ["text"],
      timeoutMs: 15_000,
      homeDir: tempDir("home"),
      env: fakeEnv("not-logged-in"),
    });
    expect(result).toMatchObject({ ok: false, error: { kind: "claude-error" }, job: { outcome: "failed", sessionId: "fake-session" } });
    expect(listClaims(library)).toEqual([]);
  });

  it("finishes the job as cancelled when the run is cancelled", async () => {
    const { library, member, paperId } = setup();
    const extract = (): Promise<ExtractClaimsResult> => Promise.resolve({ ok: false, error: { kind: "cancelled" } });
    const started: string[] = [];
    const result = await runClaimsJob(library, { paperId, requestedBy: member.id, title: "t", pages: ["x"], timeoutMs: 1, extract, onJobStarted: (jobId) => { started.push(jobId); } });
    expect(result).toMatchObject({ ok: false, job: { outcome: "cancelled" } });
    expect(started).toEqual(listJobs(library).map((job) => job.id));
  });

  it("starts no job for an unknown paper or member", async () => {
    const { library, member } = setup();
    const extract = (): Promise<ExtractClaimsResult> => Promise.reject(new Error("must not run"));
    expect(await runClaimsJob(library, { paperId: "nope", requestedBy: member.id, title: "t", pages: ["x"], timeoutMs: 1, extract })).toMatchObject({ ok: false, job: undefined, error: { kind: "library", code: "paper-not-found" } });
    expect(listJobs(library)).toEqual([]);
  });
});

describe("toProposedClaim", () => {
  const pages = ["first page", "abcdefghij the quoted passage is here klmnop"];

  it("uses the found page, zero-based, and the passage with its context", () => {
    const proposed = toProposedClaim({ text: "t", page: 1, quote: "the quoted passage is here", check: { kind: "other-page", claimedPage: 1, page: 2, start: 11, end: 37 } }, pages);
    expect(proposed).toEqual({ text: "t", page: 1, quote: { exact: "the quoted passage is here", prefix: "abcdefghij ", suffix: " klmnop" }, quoteCheck: "other-page" });
  });

  it("keeps the agent's quote and page when the quote was not found", () => {
    expect(toProposedClaim({ text: "t", page: 3, quote: "made up", check: { kind: "not-found", claimedPage: 3 } }, pages)).toEqual({ text: "t", page: 2, quote: { exact: "made up", prefix: "", suffix: "" }, quoteCheck: "not-found" });
  });
});
