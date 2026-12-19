import { getClaim, isPendingClaim, listClaims, listPapers, rejectClaim, verifyClaim, type AnyClaim, type Claim, type Library, type Member } from "@kowhai/core";
import {
  parseConfirmInput,
  parseRejectInput,
  reviewChannels,
  type ConfirmInput,
  type RejectInput,
  type ReviewClaim,
  type ReviewOutcome,
  type ReviewPaper,
} from "../shared/review";
import { serveLibraryCall, type IpcHandle, type LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export interface ReviewHost {
  readonly library: Library;
  readonly owner: () => Member;
}

function toReviewClaim(claim: AnyClaim): ReviewClaim {
  const base = {
    id: claim.id,
    text: claim.text,
    page: claim.page + 1,
    quote: { exact: claim.quote.exact, prefix: claim.quote.prefix, suffix: claim.quote.suffix },
    quoteCheck: claim.quoteCheck ?? "unchecked",
  } as const;
  if (claim.state === "rejected") {
    return { ...base, state: "rejected", reason: claim.rejectionReason };
  }
  if (claim.state === "verified" && claim.originalText !== undefined) {
    return { ...base, state: "verified", originalText: claim.originalText };
  }
  return { ...base, state: claim.state };
}

function paperTitle(csl: Readonly<Record<string, unknown>>): string {
  const title = csl["title"];
  return typeof title === "string" && title.trim().length > 0 ? title.trim() : "未命名論文";
}

export function listReview(library: Library): readonly ReviewPaper[] {
  const papers: ReviewPaper[] = [];
  for (const paper of listPapers(library)) {
    const claims = listClaims(library, { paperId: paper.id });
    if (claims.length > 0) {
      papers.push({ id: paper.id, title: paperTitle(paper.csl), claims: claims.map(toReviewClaim) });
    }
  }
  return papers;
}

function pending(library: Library, claimId: string): Claim<"pending"> | undefined {
  const claim = getClaim(library, claimId);
  return claim !== undefined && isPendingClaim(claim) ? claim : undefined;
}

export function confirmClaim(host: ReviewHost, input: ConfirmInput): ReviewOutcome {
  const claim = pending(host.library, input.claimId);
  if (claim === undefined) {
    return { ok: false, message: "這個論點已經處理過，或已不存在。" };
  }
  const result = verifyClaim(host.library, claim, host.owner(), input.text === undefined ? undefined : { text: input.text });
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export function rejectReviewClaim(host: ReviewHost, input: RejectInput): ReviewOutcome {
  const claim = pending(host.library, input.claimId);
  if (claim === undefined) {
    return { ok: false, message: "這個論點已經處理過，或已不存在。" };
  }
  const result = rejectClaim(host.library, claim, host.owner(), input.reason);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export const reviewListCall: LibraryCall<null, readonly ReviewPaper[]> = {
  channel: reviewChannels.list,
  parse: () => null,
  run: (host) => listReview(host.library),
};

export const reviewConfirmCall: LibraryCall<ConfirmInput, ReviewOutcome> = {
  channel: reviewChannels.confirm,
  parse: parseConfirmInput,
  run: (host, input) => confirmClaim(host, input),
};

export const reviewRejectCall: LibraryCall<RejectInput, ReviewOutcome> = {
  channel: reviewChannels.reject,
  parse: parseRejectInput,
  run: (host, input) => rejectReviewClaim(host, input),
};

export function serveReview(ipc: IpcHandle, host: LibraryHost): void {
  serveLibraryCall(ipc, host, reviewListCall);
  serveLibraryCall(ipc, host, reviewConfirmCall);
  serveLibraryCall(ipc, host, reviewRejectCall);
}
