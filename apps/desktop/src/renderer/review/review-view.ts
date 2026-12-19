import type { ClaimQuoteCheck, ReviewClaim, ReviewPaper } from "../../shared/review";
import type { ReviewState } from "../ui";

export const claimRejectReasons: readonly string[] = ["原文沒有這樣說", "不重要", "和別的論點重複"];

export interface ReviewProgress {
  readonly pending: number;
  readonly done: number;
  readonly total: number;
}

export function reviewProgress(paper: ReviewPaper): ReviewProgress {
  const pending = paper.claims.filter((claim) => claim.state === "pending").length;
  return { pending, done: paper.claims.length - pending, total: paper.claims.length };
}

export function badgeState(claim: ReviewClaim): ReviewState {
  return claim.state === "verified" ? "confirmed" : claim.state;
}

export function badgeLabel(claim: ReviewClaim): string {
  if (claim.state === "verified") {
    return claim.originalText === undefined ? "已確認" : "改過後確認";
  }
  return claim.state === "rejected" ? "已退回" : "待確認";
}

const quoteNotes: Readonly<Record<Exclude<ClaimQuoteCheck, "matched">, string>> = {
  "other-page": "引文在別頁找到，頁碼已改成找到的那頁。",
  "not-found": "這段引文在論文裡找不到，請對照原文。",
  "too-short": "引文太短，無法確定出處。",
  unchecked: "這段引文還沒比對過原文。",
};

export function quoteNote(check: ClaimQuoteCheck): string | undefined {
  return check === "matched" ? undefined : quoteNotes[check];
}

export function quoteFound(check: ClaimQuoteCheck | undefined): boolean {
  return check === "matched" || check === "other-page";
}

function byPage(claims: readonly ReviewClaim[]): readonly ReviewClaim[] {
  return [...claims].sort((a, b) => a.page - b.page);
}

export function pendingClaims(paper: ReviewPaper): readonly ReviewClaim[] {
  return byPage(paper.claims.filter((claim) => claim.state === "pending"));
}

export function handledClaims(paper: ReviewPaper): readonly ReviewClaim[] {
  return byPage(paper.claims.filter((claim) => claim.state !== "pending"));
}

export function pickClaim(pending: readonly ReviewClaim[], claimId: string | null, afterId: string | null = null): ReviewClaim | undefined {
  return pending.find((claim) => claim.id === claimId) ?? pending.find((claim) => claim.id === afterId) ?? pending[0];
}

export function claimBeside(pending: readonly ReviewClaim[], claimId: string, step: 1 | -1): ReviewClaim | undefined {
  const at = pending.findIndex((claim) => claim.id === claimId);
  return at === -1 ? undefined : pending[at + step];
}

export function claimAfterHandling(pending: readonly ReviewClaim[], claimId: string): string | null {
  return (claimBeside(pending, claimId, 1) ?? claimBeside(pending, claimId, -1))?.id ?? null;
}

export function pendingTotal(papers: readonly ReviewPaper[]): number {
  return papers.reduce((sum, paper) => sum + reviewProgress(paper).pending, 0);
}
