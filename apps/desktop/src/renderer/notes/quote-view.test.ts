import { describe, expect, it } from "vitest";
import { claimTarget, quoteTarget } from "./quote-view";

describe("quoteTarget", () => {
  it("reads the highlight and 0-based page a quote points at", () => {
    expect(quoteTarget({ annotationId: "anno-1", page: 2 })).toEqual({ annotationId: "anno-1", page: 2 });
    expect(quoteTarget({ annotationId: "anno-1", page: 0 })).toEqual({ annotationId: "anno-1", page: 0 });
  });

  it("has no target when the quote lost its highlight id or page", () => {
    expect(quoteTarget({ annotationId: null, page: 2 })).toBeUndefined();
    expect(quoteTarget({ annotationId: "", page: 2 })).toBeUndefined();
    expect(quoteTarget({ annotationId: "anno-1", page: null })).toBeUndefined();
    expect(quoteTarget({ annotationId: "anno-1", page: -1 })).toBeUndefined();
    expect(quoteTarget({ annotationId: "anno-1", page: 1.5 })).toBeUndefined();
    expect(quoteTarget({})).toBeUndefined();
  });
});

describe("claimTarget", () => {
  it("reads the claim and 0-based page a claim quote points at", () => {
    expect(claimTarget({ claimId: "c-1", page: 5 })).toEqual({ claimId: "c-1", page: 5 });
  });

  it("has no target when the quote lost its claim id or page", () => {
    expect(claimTarget({ claimId: "", page: 2 })).toBeUndefined();
    expect(claimTarget({ claimId: "c-1", page: null })).toBeUndefined();
    expect(claimTarget({ annotationId: "a-1", page: 2 })).toBeUndefined();
    expect(claimTarget({})).toBeUndefined();
  });
});
