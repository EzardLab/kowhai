import { describe, expect, it } from "vitest";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { badgeLabel, badgeState, claimAfterHandling, claimBeside, handledClaims, pendingClaims, pendingTotal, pickClaim, quoteFound, quoteNote, reviewProgress } from "./review-view";

function claim(id: string, state: ReviewClaim["state"], extra: Partial<ReviewClaim> = {}): ReviewClaim {
  return { id, text: id, page: 1, quote: { exact: "q", prefix: "", suffix: "" }, quoteCheck: "matched", state, ...extra };
}

const done: ReviewPaper = { id: "p1", title: "Done", claims: [claim("a", "verified"), claim("b", "rejected", { reason: "x" })] };
const open: ReviewPaper = { id: "p2", title: "Open", claims: [claim("c", "verified"), claim("d", "pending"), claim("e", "pending")] };

describe("review view helpers", () => {
  it("counts pending and done claims", () => {
    expect(reviewProgress(open)).toEqual({ pending: 2, done: 1, total: 3 });
    expect(pendingTotal([done, open])).toBe(2);
  });

  it("lists waiting and handled claims in page order", () => {
    const paper: ReviewPaper = {
      id: "p",
      title: "P",
      claims: [claim("a", "pending", { page: 8 }), claim("b", "verified", { page: 9 }), claim("c", "pending", { page: 2 }), claim("d", "rejected", { page: 1 })],
    };
    expect(pendingClaims(paper).map((each) => each.id)).toEqual(["c", "a"]);
    expect(handledClaims(paper).map((each) => each.id)).toEqual(["d", "b"]);
  });

  it("selects the chosen claim while it waits, else the first one waiting", () => {
    const waiting = pendingClaims(open);
    expect(pickClaim(waiting, "e")?.id).toBe("e");
    expect(pickClaim(waiting, "c")?.id).toBe("d");
    expect(pickClaim([], "a")).toBeUndefined();
  });

  it("selects the claim that follows as soon as the handled one stops waiting", () => {
    const waiting = pendingClaims(open);
    expect(pickClaim(waiting, "d", "e")?.id).toBe("d");
    expect(pickClaim(waiting, "c", "e")?.id).toBe("e");
    expect(pickClaim(waiting, "c", "gone")?.id).toBe("d");
  });

  it("moves between waiting claims and goes to the next one after handling", () => {
    const waiting = pendingClaims(open);
    expect([claimBeside(waiting, "d", 1)?.id, claimBeside(waiting, "d", -1)?.id]).toEqual(["e", undefined]);
    expect([claimAfterHandling(waiting, "d"), claimAfterHandling(waiting, "e"), claimAfterHandling(waiting.slice(0, 1), "d")]).toEqual(["e", "d", null]);
  });

  it("counts a quote as found only when it is in the paper", () => {
    expect([quoteFound("matched"), quoteFound("other-page")]).toEqual([true, true]);
    expect([quoteFound("not-found"), quoteFound("too-short"), quoteFound("unchecked"), quoteFound(undefined)]).toEqual([false, false, false, false]);
  });

  it("labels review states and quote checks", () => {
    expect([badgeState(claim("a", "verified")), badgeLabel(claim("a", "verified"))]).toEqual(["confirmed", "已確認"]);
    expect(badgeLabel(claim("a", "verified", { originalText: "old" }))).toBe("改過後確認");
    expect([badgeState(claim("a", "rejected")), badgeLabel(claim("a", "rejected"))]).toEqual(["rejected", "已退回"]);
    expect(badgeLabel(claim("a", "pending"))).toBe("待確認");
    expect(quoteNote("matched")).toBeUndefined();
    expect(quoteNote("not-found")).toContain("找不到");
  });
});
