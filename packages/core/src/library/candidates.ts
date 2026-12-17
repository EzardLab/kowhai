import { rejectedReview, verified } from "./boundaries/reviewed";
import { requireJob } from "./jobs";
import { insertPaper } from "./papers";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { candidateFieldsSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, transact, type Library } from "./store";
import type { AnyPaperCandidate, CslItem, Member, Paper, PaperCandidate, Result, ReviewState } from "./types";

const target: ReviewTarget = { name: "paperCandidates", missing: "candidate-not-found" };

export interface ProposedPaper {
  readonly csl: CslItem;
  readonly doi?: string;
  readonly arxivId?: string;
  readonly reason: string;
}

export function proposePapers(library: Library, jobId: string, papers: readonly ProposedPaper[]): Result<PaperCandidate<"pending">[]> {
  const job = requireJob(library, jobId);
  if (!job.ok) {
    return job;
  }
  if (job.value.finishedAt !== undefined) {
    return fail("job-finished", `Job ${jobId} already finished`);
  }
  const at = library.now();
  const created: PaperCandidate<"pending">[] = [];
  for (const paper of papers) {
    if (paper.doi === undefined && paper.arxivId === undefined) {
      return fail("invalid-input", "A found paper needs a DOI or an arXiv id");
    }
    const checked = check(candidateFieldsSchema, { ...paper, id: library.newId(), jobId, proposedAt: at });
    if (!checked.ok) {
      return checked;
    }
    created.push({ ...checked.value, state: "pending" });
  }
  transact(library, () => {
    for (const { state, ...fields } of created) {
      insertEntry(library, "paperCandidates", fields.id, { ...fields, review: { state } });
    }
  });
  return ok(created);
}

export interface AcceptedPaper {
  readonly candidate: PaperCandidate<"verified">;
  readonly paper: Paper;
}

export function verifyPaperCandidate(library: Library, candidate: PaperCandidate<"pending">, by: Member): Result<AcceptedPaper> {
  const pending = pendingEntry(library, target, candidateFieldsSchema, candidate.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { stored, fields } = pending.value;
  const review = { state: "verified" as const, verifiedBy: by.id, verifiedAt: library.now() };
  let paper: Result<Paper> = fail("invalid-input", "Paper was not added");
  transact(library, () => {
    paper = insertPaper(library, {
      csl: fields.csl,
      ...(fields.doi === undefined ? {} : { doi: fields.doi }),
      ...(fields.arxivId === undefined ? {} : { arxivId: fields.arxivId }),
      addedBy: by.id,
      fromCandidate: fields.id,
    });
    if (paper.ok) {
      stored.set("review", review);
    }
  });
  const added: Result<Paper> = paper;
  if (!added.ok) {
    return added;
  }
  return ok({ candidate: verified(fields, review), paper: added.value });
}

export function rejectPaperCandidate(library: Library, candidate: PaperCandidate<"pending">, by: Member, reason: string): Result<PaperCandidate<"rejected">> {
  const pending = pendingEntry(library, target, candidateFieldsSchema, candidate.id, by);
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

export function getPaperCandidate(library: Library, id: string): AnyPaperCandidate | undefined {
  return readOneReviewed(library, target, candidateFieldsSchema, id);
}

export interface CandidateFilter {
  readonly jobId?: string;
  readonly state?: ReviewState;
}

export function listPaperCandidates(library: Library, filter: CandidateFilter = {}): AnyPaperCandidate[] {
  return readAllReviewed(library, target, candidateFieldsSchema)
    .filter((candidate) => filter.jobId === undefined || candidate.jobId === filter.jobId)
    .filter((candidate) => filter.state === undefined || candidate.state === filter.state)
    .sort(byTimeThenId((candidate) => candidate.proposedAt));
}

export function isPendingCandidate(candidate: AnyPaperCandidate): candidate is PaperCandidate<"pending"> {
  return candidate.state === "pending";
}
