import { describe, expect, it } from "vitest";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { allTasks, firstPlace, papersByProgress, placeAfterClaims, resultPlace, samePlace, waitingTotal } from "./task-places";

function paper(id: string, states: readonly ReviewClaim["state"][]): ReviewPaper {
  const claims = states.map((state, index) => ({ id: `${id}${String(index)}`, state, page: 1, text: "t", quote: { exact: "q", prefix: "", suffix: "" }, quoteCheck: "matched" as const }));
  return { id, title: id, claims };
}

const open = paper("open", ["pending", "verified", "pending"]);
const done = paper("done", ["verified", "rejected"]);

describe("task places", () => {
  it("opens the first thing that waits, else every task", () => {
    expect(firstPlace({ folders: 1, found: 2, summaries: 1, papers: [open] })).toEqual({ kind: "folders" });
    expect(firstPlace({ folders: 0, found: 2, summaries: 1, papers: [open] })).toEqual({ kind: "found" });
    expect(firstPlace({ folders: 0, found: 0, summaries: 1, papers: [open] })).toEqual({ kind: "summaries" });
    expect(firstPlace({ folders: 0, found: 0, summaries: 0, papers: [done, open] })).toEqual({ kind: "paper", paperId: "open" });
    expect(firstPlace({ folders: 0, found: 0, summaries: 0, papers: [done] })).toEqual(allTasks);
  });

  it("goes on to another paper's claims first, then to whatever waits, then stops", () => {
    expect(placeAfterClaims({ folders: 1, found: 0, summaries: 0, papers: [done, open] })).toEqual({ kind: "paper", paperId: "open" });
    expect(placeAfterClaims({ folders: 0, found: 3, summaries: 0, papers: [done] })).toEqual({ kind: "found" });
    expect(placeAfterClaims({ folders: 0, found: 0, summaries: 2, papers: [done] })).toEqual({ kind: "summaries" });
    expect(placeAfterClaims({ folders: 0, found: 0, summaries: 0, papers: [done] })).toBeNull();
  });

  it("counts everything that waits and keeps finished papers apart", () => {
    expect(waitingTotal({ folders: 1, found: 3, summaries: 2, papers: [open, done] })).toBe(8);
    expect(papersByProgress([done, open])).toEqual({ waiting: [open], done: [done] });
  });

  it("opens a task's own results", () => {
    expect(resultPlace({ kind: "find-papers" })).toEqual({ kind: "found" });
    expect(resultPlace({ kind: "classify", paperId: "p" })).toEqual({ kind: "folders" });
    expect(resultPlace({ kind: "extract-claims", paperId: "p" })).toEqual({ kind: "paper", paperId: "p" });
    expect(resultPlace({ kind: "extract-claims" })).toEqual(allTasks);
    expect(resultPlace({ kind: "summarize", paperId: "p" })).toEqual({ kind: "summaries" });
  });

  it("tells places apart", () => {
    expect(samePlace({ kind: "paper", paperId: "a" }, { kind: "paper", paperId: "b" })).toBe(false);
    expect(samePlace(allTasks, { kind: "tasks", filter: "failed" })).toBe(false);
    expect(samePlace({ kind: "found" }, { kind: "found" })).toBe(true);
    expect(samePlace({ kind: "found" }, { kind: "folders" })).toBe(false);
    expect(samePlace({ kind: "summaries" }, { kind: "summaries" })).toBe(true);
  });
});
