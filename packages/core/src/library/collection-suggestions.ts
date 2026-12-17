import { rejectedReview, verified } from "./boundaries/reviewed";
import { requireJob } from "./jobs";
import { addToPaperCollection, createPaperCollection, findPaperCollectionByName, getPaperCollection } from "./paper-collections";
import { getPaper, requirePaper } from "./papers";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { suggestionFieldsSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, transact, type Library } from "./store";
import type { AnyCollectionSuggestion, CollectionSuggestion, Member, PaperCollection, Result, ReviewState, SuggestionTarget } from "./types";

const target: ReviewTarget = { name: "collectionSuggestions", missing: "suggestion-not-found" };

export interface ProposedSuggestion {
  readonly paperId: string;
  readonly target: SuggestionTarget;
  readonly reason: string;
}

export type SuggestionSkipReason = "paper-not-found" | "collection-not-found" | "already-in-collection" | "already-pending" | "duplicate";

export interface SkippedSuggestion {
  readonly suggestion: ProposedSuggestion;
  readonly reason: SuggestionSkipReason;
}

export interface SuggestionProposal {
  readonly proposed: CollectionSuggestion<"pending">[];
  readonly skipped: SkippedSuggestion[];
}

type Placement = { readonly ok: true; readonly target: SuggestionTarget } | { readonly ok: false; readonly reason: SuggestionSkipReason };

function placement(library: Library, paperId: string, wanted: SuggestionTarget): Placement {
  if (getPaper(library, paperId) === undefined) {
    return { ok: false, reason: "paper-not-found" };
  }
  if (wanted.kind === "new") {
    if (wanted.parentId !== undefined && getPaperCollection(library, wanted.parentId) === undefined) {
      return { ok: false, reason: "collection-not-found" };
    }
    const same = findPaperCollectionByName(library, wanted.name, wanted.parentId);
    return same === undefined ? { ok: true, target: wanted } : placement(library, paperId, { kind: "existing", collectionId: same.id });
  }
  const existing = getPaperCollection(library, wanted.collectionId);
  if (existing === undefined) {
    return { ok: false, reason: "collection-not-found" };
  }
  return existing.paperIds.includes(paperId) ? { ok: false, reason: "already-in-collection" } : { ok: true, target: wanted };
}

export function proposeCollectionSuggestions(library: Library, jobId: string, suggestions: readonly ProposedSuggestion[]): Result<SuggestionProposal> {
  const job = requireJob(library, jobId);
  if (!job.ok) {
    return job;
  }
  if (job.value.kind !== "classify") {
    return fail("invalid-input", `Job ${jobId} is not a classify job`);
  }
  if (job.value.finishedAt !== undefined) {
    return fail("job-finished", `Job ${jobId} already finished`);
  }
  const waiting = new Set(listCollectionSuggestions(library, { state: "pending" }).map((suggestion) => suggestion.paperId));
  const seen = new Set<string>();
  const at = library.now();
  const proposed: CollectionSuggestion<"pending">[] = [];
  const skipped: SkippedSuggestion[] = [];
  for (const suggestion of suggestions) {
    const checked = check(suggestionFieldsSchema, { ...suggestion, id: library.newId(), jobId, proposedAt: at });
    if (!checked.ok) {
      return checked;
    }
    const placed = placement(library, checked.value.paperId, checked.value.target);
    if (!placed.ok) {
      skipped.push({ suggestion, reason: placed.reason });
      continue;
    }
    const repeat = waiting.has(checked.value.paperId) ? "already-pending" : seen.has(checked.value.paperId) ? "duplicate" : undefined;
    if (repeat !== undefined) {
      skipped.push({ suggestion, reason: repeat });
      continue;
    }
    seen.add(checked.value.paperId);
    proposed.push({ ...checked.value, target: placed.target, state: "pending" });
  }
  transact(library, () => {
    for (const { state, ...fields } of proposed) {
      insertEntry(library, "collectionSuggestions", fields.id, { ...fields, review: { state } });
    }
  });
  return ok({ proposed, skipped });
}

export interface AcceptedSuggestion {
  readonly suggestion: CollectionSuggestion<"verified">;
  readonly collection: PaperCollection;
}

function destination(library: Library, wanted: SuggestionTarget, by: Member): Result<() => Result<PaperCollection>> {
  if (wanted.kind === "existing") {
    const existing = getPaperCollection(library, wanted.collectionId);
    return existing === undefined ? fail("collection-not-found", `No collection ${wanted.collectionId}`) : ok(() => ok(existing));
  }
  const same = findPaperCollectionByName(library, wanted.name, wanted.parentId);
  if (same !== undefined) {
    return ok(() => ok(same));
  }
  if (wanted.parentId !== undefined && getPaperCollection(library, wanted.parentId) === undefined) {
    return fail("collection-not-found", `No collection ${wanted.parentId}`);
  }
  return ok(() => createPaperCollection(library, by.id, wanted.name, wanted.parentId));
}

export function verifyCollectionSuggestion(library: Library, suggestion: CollectionSuggestion<"pending">, by: Member): Result<AcceptedSuggestion> {
  const pending = pendingEntry(library, target, suggestionFieldsSchema, suggestion.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { stored, fields } = pending.value;
  const paper = requirePaper(library, fields.paperId);
  if (!paper.ok) {
    return paper;
  }
  const folder = destination(library, fields.target, by);
  if (!folder.ok) {
    return folder;
  }
  const review = { state: "verified" as const, verifiedBy: by.id, verifiedAt: library.now() };
  let placed: Result<PaperCollection> = fail("invalid-input", "Paper was not placed");
  transact(library, () => {
    const made = folder.value();
    placed = made.ok ? addToPaperCollection(library, made.value.id, [fields.paperId]) : made;
    if (placed.ok) {
      stored.set("review", review);
    }
  });
  const collection: Result<PaperCollection> = placed;
  if (!collection.ok) {
    return collection;
  }
  return ok({ suggestion: verified(fields, review), collection: collection.value });
}

export function rejectCollectionSuggestion(library: Library, suggestion: CollectionSuggestion<"pending">, by: Member, reason: string): Result<CollectionSuggestion<"rejected">> {
  const pending = pendingEntry(library, target, suggestionFieldsSchema, suggestion.id, by);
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

export function getCollectionSuggestion(library: Library, id: string): AnyCollectionSuggestion | undefined {
  return readOneReviewed(library, target, suggestionFieldsSchema, id);
}

export interface SuggestionFilter {
  readonly jobId?: string;
  readonly paperId?: string;
  readonly state?: ReviewState;
}

export function listCollectionSuggestions(library: Library, filter: SuggestionFilter = {}): AnyCollectionSuggestion[] {
  return readAllReviewed(library, target, suggestionFieldsSchema)
    .filter((suggestion) => filter.jobId === undefined || suggestion.jobId === filter.jobId)
    .filter((suggestion) => filter.paperId === undefined || suggestion.paperId === filter.paperId)
    .filter((suggestion) => filter.state === undefined || suggestion.state === filter.state)
    .sort(byTimeThenId((suggestion) => suggestion.proposedAt));
}

export function isPendingCollectionSuggestion(suggestion: AnyCollectionSuggestion): suggestion is CollectionSuggestion<"pending"> {
  return suggestion.state === "pending";
}
