import { rejectedReview, verified } from "./boundaries/reviewed";
import { requireJob } from "./jobs";
import { requirePaper } from "./papers";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { claimFieldsSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, transact, type Library } from "./store";
import type { AnyClaim, Claim, Member, QuoteCheck, Result, ReviewState, TextQuote } from "./types";

const target: ReviewTarget = { name: "claims", missing: "claim-not-found" };

export interface ProposedClaim {
  readonly text: string;
  readonly page: number;
  readonly quote: TextQuote;
  readonly quoteCheck?: QuoteCheck;
}

export interface ClaimProposal {
  readonly jobId: string;
  readonly paperId: string;
  readonly claims: readonly ProposedClaim[];
}

export function proposeClaims(library: Library, proposal: ClaimProposal): Result<Claim<"pending">[]> {
  const job = requireJob(library, proposal.jobId);
  if (!job.ok) {
    return job;
  }
  if (job.value.finishedAt !== undefined) {
    return fail("job-finished", `Job ${proposal.jobId} already finished`);
  }
  const paper = requirePaper(library, proposal.paperId);
  if (!paper.ok) {
    return paper;
  }
  const at = library.now();
  const created: Claim<"pending">[] = [];
  for (const claim of proposal.claims) {
    const checked = check(claimFieldsSchema, { ...claim, id: library.newId(), jobId: proposal.jobId, paperId: proposal.paperId, proposedAt: at });
    if (!checked.ok) {
      return checked;
    }
    created.push({ ...checked.value, state: "pending" });
  }
  transact(library, () => {
    for (const { state, ...fields } of created) {
      insertEntry(library, "claims", fields.id, { ...fields, review: { state } });
    }
  });
  return ok(created);
}

export interface ClaimEdit {
  readonly text: string;
}

export function verifyClaim(library: Library, claim: Claim<"pending">, by: Member, edit?: ClaimEdit): Result<Claim<"verified">> {
  const pending = pendingEntry(library, target, claimFieldsSchema, claim.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { stored, fields } = pending.value;
  const text = edit?.text ?? fields.text;
  if (text.trim().length === 0) {
    return fail("invalid-input", "A claim needs text");
  }
  const review = {
    state: "verified" as const,
    verifiedBy: by.id,
    verifiedAt: library.now(),
    ...(text === fields.text ? {} : { originalText: fields.text }),
  };
  transact(library, () => {
    if (text !== fields.text) {
      stored.set("text", text);
    }
    stored.set("review", review);
  });
  return ok(verified({ ...fields, text }, review));
}

export function rejectClaim(library: Library, claim: Claim<"pending">, by: Member, reason: string): Result<Claim<"rejected">> {
  const pending = pendingEntry(library, target, claimFieldsSchema, claim.id, by);
  if (!pending.ok) {
    return pending;
  }
  const review = rejection(library, by, reason);
  if (!review.ok) {
    return review;
  }
  transact(library, () => {
    pending.value.stored.set("review", review.value);
  });
  return ok({ ...pending.value.fields, ...rejectedReview(review.value) });
}

export function getClaim(library: Library, id: string): AnyClaim | undefined {
  return readOneReviewed(library, target, claimFieldsSchema, id);
}

export interface ClaimFilter {
  readonly paperId?: string;
  readonly state?: ReviewState;
}

export function listClaims(library: Library, filter: ClaimFilter = {}): AnyClaim[] {
  return readAllReviewed(library, target, claimFieldsSchema)
    .filter((claim) => filter.paperId === undefined || claim.paperId === filter.paperId)
    .filter((claim) => filter.state === undefined || claim.state === filter.state)
    .sort(byTimeThenId((claim) => claim.proposedAt));
}

export function isPendingClaim(claim: AnyClaim): claim is Claim<"pending"> {
  return claim.state === "pending";
}
