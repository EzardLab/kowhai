import { rejectedReview, verified } from "./boundaries/reviewed";
import { getComparison, requireComparison } from "./comparisons";
import { requireJob } from "./jobs";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { comparisonAnswerTextSchema, comparisonCellFieldsSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, transact, type Library } from "./store";
import type { AnyComparisonCell, Comparison, ComparisonCell, Member, QuoteCheck, Result, ReviewState, TextQuote } from "./types";

const target: ReviewTarget = { name: "comparisonCells", missing: "cell-not-found" };

export interface ProposedCell {
  readonly paperId: string;
  readonly questionId: string;
  readonly text: string;
  readonly page: number;
  readonly quote: TextQuote;
  readonly quoteCheck?: QuoteCheck;
}

export interface CellProposal {
  readonly jobId: string;
  readonly comparisonId: string;
  readonly cells: readonly ProposedCell[];
}

function inTable(comparison: Comparison, cell: { readonly paperId: string; readonly questionId: string }): Result<true> {
  if (!comparison.paperIds.includes(cell.paperId)) {
    return fail("paper-not-found", `Paper ${cell.paperId} is not in comparison ${comparison.id}`);
  }
  if (!comparison.questions.some((question) => question.id === cell.questionId)) {
    return fail("question-not-found", `No question ${cell.questionId} in comparison ${comparison.id}`);
  }
  return ok(true);
}

function shown(library: Library, cell: AnyComparisonCell): boolean {
  const comparison = getComparison(library, cell.comparisonId);
  return comparison !== undefined && inTable(comparison, cell).ok;
}

export function proposeComparisonCells(library: Library, proposal: CellProposal): Result<ComparisonCell<"pending">[]> {
  const job = requireJob(library, proposal.jobId);
  if (!job.ok) {
    return job;
  }
  if (job.value.finishedAt !== undefined) {
    return fail("job-finished", `Job ${proposal.jobId} already finished`);
  }
  const comparison = requireComparison(library, proposal.comparisonId);
  if (!comparison.ok) {
    return comparison;
  }
  const at = library.now();
  const created: ComparisonCell<"pending">[] = [];
  for (const cell of proposal.cells) {
    const placed = inTable(comparison.value, cell);
    if (!placed.ok) {
      return placed;
    }
    const checked = check(comparisonCellFieldsSchema, { ...cell, id: library.newId(), jobId: proposal.jobId, comparisonId: proposal.comparisonId, proposedAt: at });
    if (!checked.ok) {
      return checked;
    }
    created.push({ ...checked.value, state: "pending" });
  }
  transact(library, () => {
    for (const { state, ...fields } of created) {
      insertEntry(library, "comparisonCells", fields.id, { ...fields, review: { state } });
    }
  });
  return ok(created);
}

export interface CellEdit {
  readonly text: string;
}

export function verifyComparisonCell(library: Library, cell: ComparisonCell<"pending">, by: Member, edit?: CellEdit): Result<ComparisonCell<"verified">> {
  const pending = pendingEntry(library, target, comparisonCellFieldsSchema, cell.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { stored, fields } = pending.value;
  const comparison = requireComparison(library, fields.comparisonId);
  if (!comparison.ok) {
    return comparison;
  }
  const placed = inTable(comparison.value, fields);
  if (!placed.ok) {
    return placed;
  }
  const text = check(comparisonAnswerTextSchema, edit?.text ?? fields.text);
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

export function rejectComparisonCell(library: Library, cell: ComparisonCell<"pending">, by: Member, reason: string): Result<ComparisonCell<"rejected">> {
  const pending = pendingEntry(library, target, comparisonCellFieldsSchema, cell.id, by);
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

export function getComparisonCell(library: Library, id: string): AnyComparisonCell | undefined {
  const cell = readOneReviewed(library, target, comparisonCellFieldsSchema, id);
  return cell !== undefined && shown(library, cell) ? cell : undefined;
}

export interface CellFilter {
  readonly comparisonId?: string;
  readonly paperId?: string;
  readonly questionId?: string;
  readonly state?: ReviewState;
}

export function listComparisonCells(library: Library, filter: CellFilter = {}): AnyComparisonCell[] {
  return readAllReviewed(library, target, comparisonCellFieldsSchema)
    .filter((cell) => filter.comparisonId === undefined || cell.comparisonId === filter.comparisonId)
    .filter((cell) => filter.paperId === undefined || cell.paperId === filter.paperId)
    .filter((cell) => filter.questionId === undefined || cell.questionId === filter.questionId)
    .filter((cell) => filter.state === undefined || cell.state === filter.state)
    .filter((cell) => shown(library, cell))
    .sort(byTimeThenId((cell) => cell.proposedAt));
}

export function isPendingComparisonCell(cell: AnyComparisonCell): cell is ComparisonCell<"pending"> {
  return cell.state === "pending";
}

function isVerifiedComparisonCell(cell: AnyComparisonCell): cell is ComparisonCell<"verified"> {
  return cell.state === "verified";
}

export function comparisonAnswer(library: Library, comparisonId: string, paperId: string, questionId: string): ComparisonCell<"verified"> | undefined {
  return listComparisonCells(library, { comparisonId, paperId, questionId })
    .filter(isVerifiedComparisonCell)
    .sort(byTimeThenId((cell) => cell.verifiedAt))
    .at(-1);
}
