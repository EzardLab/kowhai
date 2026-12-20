import { rejectedReview, verified } from "./boundaries/reviewed";
import { requireJob } from "./jobs";
import { requirePaper } from "./papers";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { summaryFieldsSchema, summaryTextSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, transact, type Library } from "./store";
import type { AnyPaperSummary, Member, PaperSummary, Result, ReviewState } from "./types";

const target: ReviewTarget = { name: "paperSummaries", missing: "summary-not-found" };

export interface SummaryProposal {
  readonly jobId: string;
  readonly paperId: string;
  readonly text: string;
}

export function proposeSummary(library: Library, proposal: SummaryProposal): Result<PaperSummary<"pending">> {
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
  const checked = check(summaryFieldsSchema, { id: library.newId(), jobId: proposal.jobId, paperId: proposal.paperId, text: proposal.text, proposedAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const fields = checked.value;
  transact(library, () => {
    insertEntry(library, "paperSummaries", fields.id, { ...fields, review: { state: "pending" } });
  });
  const created: PaperSummary<"pending"> = { ...fields, state: "pending" };
  return ok(created);
}

export interface SummaryEdit {
  readonly text: string;
}

export function verifySummary(library: Library, summary: PaperSummary<"pending">, by: Member, edit?: SummaryEdit): Result<PaperSummary<"verified">> {
  const pending = pendingEntry(library, target, summaryFieldsSchema, summary.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { stored, fields } = pending.value;
  const text = check(summaryTextSchema, edit?.text ?? fields.text);
  if (!text.ok) {
    return text;
  }
  const review = {
    state: "verified" as const,
    verifiedBy: by.id,
    verifiedAt: library.now(),
    ...(text.value === fields.text ? {} : { originalText: fields.text }),
  };
  transact(library, () => {
    if (text.value !== fields.text) {
      stored.set("text", text.value);
    }
    stored.set("review", review);
  });
  return ok(verified({ ...fields, text: text.value }, review));
}

export function rejectSummary(library: Library, summary: PaperSummary<"pending">, by: Member, reason: string): Result<PaperSummary<"rejected">> {
  const pending = pendingEntry(library, target, summaryFieldsSchema, summary.id, by);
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

export function getSummary(library: Library, id: string): AnyPaperSummary | undefined {
  return readOneReviewed(library, target, summaryFieldsSchema, id);
}

export interface SummaryFilter {
  readonly paperId?: string;
  readonly state?: ReviewState;
}

export function listSummaries(library: Library, filter: SummaryFilter = {}): AnyPaperSummary[] {
  return readAllReviewed(library, target, summaryFieldsSchema)
    .filter((summary) => filter.paperId === undefined || summary.paperId === filter.paperId)
    .filter((summary) => filter.state === undefined || summary.state === filter.state)
    .sort(byTimeThenId((summary) => summary.proposedAt));
}

export function isPendingSummary(summary: AnyPaperSummary): summary is PaperSummary<"pending"> {
  return summary.state === "pending";
}

function isVerifiedSummary(summary: AnyPaperSummary): summary is PaperSummary<"verified"> {
  return summary.state === "verified";
}

export function currentSummary(library: Library, paperId: string): PaperSummary<"verified"> | undefined {
  return listSummaries(library, { paperId })
    .filter(isVerifiedSummary)
    .sort(byTimeThenId((summary) => summary.verifiedAt))
    .at(-1);
}
