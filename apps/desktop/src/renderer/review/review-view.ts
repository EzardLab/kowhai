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

function byPage(claims: readonly ReviewClaim[]): readonly ReviewClaim[] {
  return [...claims].sort((a, b) => a.page - b.page);
}

export function pendingClaims(paper: ReviewPaper): readonly ReviewClaim[] {
  return byPage(paper.claims.filter((claim) => claim.state === "pending"));
}

export function handledClaims(paper: ReviewPaper): readonly ReviewClaim[] {
  return byPage(paper.claims.filter((claim) => claim.state !== "pending"));
}

export function pickClaim(pending: readonly ReviewClaim[], claimId: string | null): ReviewClaim | undefined {
  return pending.find((claim) => claim.id === claimId) ?? pending[0];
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

export type ReviewPlace = { readonly kind: "paper"; readonly paperId: string } | { readonly kind: "folders" };

export function shownPlace(chosen: ReviewPlace | null, papers: readonly ReviewPaper[], pendingFolders: number): ReviewPlace | null {
  if (chosen !== null && (chosen.kind === "folders" || papers.some((paper) => paper.id === chosen.paperId))) {
    return chosen;
  }
  if (pendingFolders > 0 && pendingTotal(papers) === 0) {
    return { kind: "folders" };
  }
  const paper = pickPaper(papers, null);
  return paper === undefined ? null : { kind: "paper", paperId: paper.id };
}

export function nextPlace(papers: readonly ReviewPaper[], pendingFolders: number): ReviewPlace | null {
  const paper = papers.find((each) => reviewProgress(each).pending > 0);
  if (paper !== undefined) {
    return { kind: "paper", paperId: paper.id };
  }
  return pendingFolders > 0 ? { kind: "folders" } : null;
}
