import { describe, expect, it } from "vitest";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { badgeLabel, badgeState, claimAfterHandling, claimBeside, handledClaims, nextPlace, pendingClaims, pendingTotal, pickClaim, pickPaper, quoteNote, reviewProgress, shownPlace } from "./review-view";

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

  it("opens the chosen paper, else the first with pending claims", () => {
    expect(pickPaper([done, open], null)?.id).toBe("p2");
    expect(pickPaper([done, open], "p1")?.id).toBe("p1");
    expect(pickPaper([done], "gone")?.id).toBe("p1");
    expect(pickPaper([], null)).toBeUndefined();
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

  it("moves between waiting claims and goes to the next one after handling", () => {
    const waiting = pendingClaims(open);
    expect([claimBeside(waiting, "d", 1)?.id, claimBeside(waiting, "d", -1)?.id]).toEqual(["e", undefined]);
    expect([claimAfterHandling(waiting, "d"), claimAfterHandling(waiting, "e"), claimAfterHandling(waiting.slice(0, 1), "d")]).toEqual(["e", "d", null]);
  });

  it("opens papers with waiting claims first, then folder changes", () => {
    expect(shownPlace(null, [done, open], 2)).toEqual({ kind: "paper", paperId: "p2" });
    expect(shownPlace(null, [done], 2)).toEqual({ kind: "folders" });
    expect(shownPlace(null, [done], 0)).toEqual({ kind: "paper", paperId: "p1" });
    expect(shownPlace(null, [], 0)).toBeNull();
    expect(shownPlace({ kind: "paper", paperId: "p1" }, [done, open], 2)).toEqual({ kind: "paper", paperId: "p1" });
    expect(shownPlace({ kind: "paper", paperId: "gone" }, [open], 0)).toEqual({ kind: "paper", paperId: "p2" });
    expect([nextPlace([done, open], 1), nextPlace([done], 1), nextPlace([done], 0)]).toEqual([{ kind: "paper", paperId: "p2" }, { kind: "folders" }, null]);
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
