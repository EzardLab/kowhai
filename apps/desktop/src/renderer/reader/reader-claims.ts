import type { AnyClaim, Claim } from "@kowhai/core";
import type { ClaimMark } from "@kowhai/reader-bridge";

export type ShownClaim = Claim<"pending"> | Claim<"verified">;

const claimColors: Readonly<Record<ShownClaim["state"], string>> = {
  pending: "#8db577",
  verified: "#4f7a40",
};

export function shownClaims(claims: readonly AnyClaim[]): ShownClaim[] {
  return claims
    .filter((claim): claim is ShownClaim => claim.state !== "rejected")
    .sort((a, b) => a.page - b.page || a.proposedAt.localeCompare(b.proposedAt));
}

export function quoteIsDoubtful(claim: ShownClaim): boolean {
  return claim.quoteCheck === "not-found" || claim.quoteCheck === "too-short";
}

export function claimMarks(claims: readonly ShownClaim[]): ClaimMark[] {
  return claims
    .filter((claim) => !quoteIsDoubtful(claim))
    .map((claim) => ({
      id: claim.id,
      page: claim.page,
      quote: claim.quote,
      color: claimColors[claim.state],
      comment: claim.state === "pending" ? `待確認：${claim.text}` : claim.text,
      authorName: "AI",
      createdAt: claim.proposedAt,
    }));
}
