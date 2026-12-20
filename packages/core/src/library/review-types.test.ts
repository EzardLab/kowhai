import { describe, expectTypeOf, it } from "vitest";
import type { proposeClaims, proposeComparisonCells, rejectComparisonCell, verifyComparisonCell, proposeSummary, rejectSummary, verifySummary, proposeCollectionSuggestions, proposeRemovals, rejectClaim, verifyClaim, verifyCollectionSuggestion, verifyPaperCandidate, verifyRemovalSuggestion } from "./index";
import type { AnyComparisonCell, ComparisonCell, AnyPaperSummary, PaperSummary, AnyClaim, AnyCollectionSuggestion, AnyRemovalSuggestion, Claim, CollectionSuggestion, PaperCandidate, RemovalSuggestion, Result } from "./types";

describe("review state types", () => {
  it("a pending or rejected claim is not a verified claim", () => {
    expectTypeOf<Claim<"pending">>().not.toExtend<Claim<"verified">>();
    expectTypeOf<Claim<"rejected">>().not.toExtend<Claim<"verified">>();
    expectTypeOf<PaperCandidate<"pending">>().not.toExtend<PaperCandidate<"verified">>();
  });

  it("a plain object with state verified is not a verified claim", () => {
    type Forged = Omit<Claim<"pending">, "state"> & { state: "verified"; verifiedBy: string; verifiedAt: string };
    expectTypeOf<Forged>().not.toExtend<Claim<"verified">>();
  });

  it("agent output comes back pending, and only review functions return verified", () => {
    expectTypeOf<ReturnType<typeof proposeClaims>>().toEqualTypeOf<Result<Claim<"pending">[]>>();
    expectTypeOf<ReturnType<typeof verifyClaim>>().toEqualTypeOf<Result<Claim<"verified">>>();
    expectTypeOf<ReturnType<typeof rejectClaim>>().toEqualTypeOf<Result<Claim<"rejected">>>();
  });

  it("a rejected item keeps the agent's reason and adds the reviewer's own", () => {
    expectTypeOf<PaperCandidate<"rejected">["reason"]>().toEqualTypeOf<string>();
    expectTypeOf<PaperCandidate<"rejected">["rejectionReason"]>().toEqualTypeOf<string>();
    expectTypeOf<Claim<"rejected">["rejectionReason"]>().toEqualTypeOf<string>();
  });

  it("review functions accept only pending items", () => {
    expectTypeOf<Claim<"verified">>().not.toExtend<Parameters<typeof verifyClaim>[1]>();
    expectTypeOf<Claim<"rejected">>().not.toExtend<Parameters<typeof verifyClaim>[1]>();
    expectTypeOf<AnyClaim>().not.toExtend<Parameters<typeof verifyClaim>[1]>();
    expectTypeOf<PaperCandidate<"verified">>().not.toExtend<Parameters<typeof verifyPaperCandidate>[1]>();
  });

  it("an agent's folder suggestion comes back pending and only a member's review places the paper", () => {
    expectTypeOf<CollectionSuggestion<"pending">>().not.toExtend<CollectionSuggestion<"verified">>();
    expectTypeOf<ReturnType<typeof proposeCollectionSuggestions>>().toExtend<Result<{ readonly proposed: CollectionSuggestion<"pending">[] }>>();
    expectTypeOf<AnyCollectionSuggestion>().not.toExtend<Parameters<typeof verifyCollectionSuggestion>[1]>();
    expectTypeOf<CollectionSuggestion<"rejected">>().not.toExtend<Parameters<typeof verifyCollectionSuggestion>[1]>();
  });

  it("an agent's removal suggestion comes back pending and only a pending one can be approved", () => {
    expectTypeOf<ReturnType<typeof proposeRemovals>>().toExtend<Result<{ readonly proposed: RemovalSuggestion<"pending">[] }>>();
    expectTypeOf<RemovalSuggestion<"pending">>().not.toExtend<RemovalSuggestion<"verified">>();
    expectTypeOf<AnyRemovalSuggestion>().not.toExtend<Parameters<typeof verifyRemovalSuggestion>[1]>();
  });

  it("an agent's comparison cell comes back pending and only a member's review confirms it", () => {
    expectTypeOf<ComparisonCell<"pending">>().not.toExtend<ComparisonCell<"verified">>();
    expectTypeOf<ReturnType<typeof proposeComparisonCells>>().toEqualTypeOf<Result<ComparisonCell<"pending">[]>>();
    expectTypeOf<ReturnType<typeof verifyComparisonCell>>().toEqualTypeOf<Result<ComparisonCell<"verified">>>();
    expectTypeOf<ReturnType<typeof rejectComparisonCell>>().toEqualTypeOf<Result<ComparisonCell<"rejected">>>();
    expectTypeOf<AnyComparisonCell>().not.toExtend<Parameters<typeof verifyComparisonCell>[1]>();
    expectTypeOf<ComparisonCell<"rejected">>().not.toExtend<Parameters<typeof verifyComparisonCell>[1]>();
  });

  it("an agent's summary comes back pending and only a member's review confirms it", () => {
    expectTypeOf<PaperSummary<"pending">>().not.toExtend<PaperSummary<"verified">>();
    expectTypeOf<ReturnType<typeof proposeSummary>>().toEqualTypeOf<Result<PaperSummary<"pending">>>();
    expectTypeOf<ReturnType<typeof verifySummary>>().toEqualTypeOf<Result<PaperSummary<"verified">>>();
    expectTypeOf<ReturnType<typeof rejectSummary>>().toEqualTypeOf<Result<PaperSummary<"rejected">>>();
    expectTypeOf<AnyPaperSummary>().not.toExtend<Parameters<typeof verifySummary>[1]>();
    expectTypeOf<PaperSummary<"rejected">>().not.toExtend<Parameters<typeof verifySummary>[1]>();
  });
});
