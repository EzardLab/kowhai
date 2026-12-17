import type { ClaimQuoteCheck, ReviewClaim, ReviewPaper } from "../../shared/review";
import type { ReviewState } from "../ui";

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

export function pickPaper(papers: readonly ReviewPaper[], paperId: string | null): ReviewPaper | undefined {
  const chosen = papers.find((paper) => paper.id === paperId);
  return chosen ?? papers.find((paper) => reviewProgress(paper).pending > 0) ?? papers[0];
}

export function pickClaim(paper: ReviewPaper | undefined, claimId: string | null): ReviewClaim | undefined {
  if (paper === undefined) {
    return undefined;
  }
  return paper.claims.find((claim) => claim.id === claimId) ?? paper.claims.find((claim) => claim.state === "pending") ?? paper.claims[0];
}

export function pendingTotal(papers: readonly ReviewPaper[]): number {
  return papers.reduce((sum, paper) => sum + reviewProgress(paper).pending, 0);
}
