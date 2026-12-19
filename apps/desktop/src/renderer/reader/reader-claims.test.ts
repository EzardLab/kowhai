import { addPaper, ensureMember, listClaims, openLibrary, proposeClaims, rejectClaim, startJob, verifyClaim, type ProposedClaim, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { claimMarks, shownClaims } from "./reader-claims";

function must<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

const proposed = (text: string, page: number, quoteCheck: ProposedClaim["quoteCheck"] = "matched"): ProposedClaim => ({
  text,
  page,
  quote: { exact: `words for ${text}`, prefix: "", suffix: "" },
  quoteCheck,
});

function claimsInEveryState() {
  let next = 0;
  const library = openLibrary(new Y.Doc(), { now: () => "2026-12-19T00:00:00.000Z", newId: () => `id-${String((next += 1))}` });
  const owner = must(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = must(addPaper(library, owner.id, { csl: { type: "article-journal", title: "Paper" } }));
  const job = must(startJob(library, owner.id, { kind: "extract-claims", paperIds: [paper.id] }));
  const [confirmed, refused] = must(
    proposeClaims(library, {
      jobId: job.id,
      paperId: paper.id,
      claims: [proposed("confirmed", 4), proposed("refused", 0), proposed("waiting", 2), proposed("doubtful", 3, "not-found")],
    }),
  );
  if (confirmed === undefined || refused === undefined) {
    throw new Error("no claims");
  }
  must(verifyClaim(library, confirmed, owner));
  must(rejectClaim(library, refused, owner, "no"));
  return listClaims(library, { paperId: paper.id });
}

describe("claims in the reader", () => {
  it("lists waiting and confirmed claims in page order and leaves out rejected ones", () => {
    expect(shownClaims(claimsInEveryState()).map((claim) => claim.text)).toEqual(["waiting", "doubtful", "confirmed"]);
  });

  it("marks the claims whose quote was found, and says which still wait", () => {
    const marks = claimMarks(shownClaims(claimsInEveryState()));
    expect(marks.map((mark) => mark.comment)).toEqual(["待確認：waiting", "confirmed"]);
    expect(new Set(marks.map((mark) => mark.color)).size).toBe(2);
  });
});
