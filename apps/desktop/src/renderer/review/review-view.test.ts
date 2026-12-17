import { describe, expect, it } from "vitest";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { badgeLabel, badgeState, pendingTotal, pickClaim, pickPaper, quoteNote, reviewProgress } from "./review-view";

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

  it("selects the chosen claim, else the first pending one", () => {
    expect(pickClaim(open, null)?.id).toBe("d");
    expect(pickClaim(open, "c")?.id).toBe("c");
    expect(pickClaim(done, null)?.id).toBe("a");
    expect(pickClaim(undefined, "a")).toBeUndefined();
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
