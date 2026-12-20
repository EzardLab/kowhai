import { rejectedReview, verified } from "./boundaries/reviewed";
import { requireJob } from "./jobs";
import { listCollectionSuggestions } from "./collection-suggestions";
import { getPaperCollection, removePaperCollection, withDescendants } from "./paper-collections";
import { getPaper, removePaper } from "./papers";
import { pendingEntry, readAllReviewed, readOneReviewed, rejection, type ReviewTarget } from "./review";
import { removalFieldsSchema } from "./schemas";
import { byTimeThenId, check, entry, fail, insertEntry, ok, transact, type Collection, type Library } from "./store";
import type { AnyCollectionSuggestion, AnyRemovalSuggestion, Member, RemovalSuggestion, RemovalTarget, Result, ReviewState } from "./types";

const stored: ReviewTarget = { name: "removalSuggestions", missing: "suggestion-not-found" };

export interface ProposedRemoval {
  readonly target: RemovalTarget;
  readonly reason: string;
}

export type RemovalSkipReason = "paper-not-found" | "collection-not-found" | "already-pending" | "duplicate";

export interface SkippedRemoval {
  readonly removal: ProposedRemoval;
  readonly reason: RemovalSkipReason;
}

export interface RemovalProposal {
  readonly proposed: RemovalSuggestion<"pending">[];
  readonly skipped: SkippedRemoval[];
}

function missing(library: Library, target: RemovalTarget): RemovalSkipReason | undefined {
  if (target.kind === "paper") {
    return getPaper(library, target.paperId) === undefined ? "paper-not-found" : undefined;
  }
  return getPaperCollection(library, target.collectionId) === undefined ? "collection-not-found" : undefined;
}

function targetKey(target: RemovalTarget): string {
  return JSON.stringify([target.kind, target.kind === "paper" ? target.paperId : target.collectionId]);
}

const proposedRemovalSchema = removalFieldsSchema.pick({ target: true, reason: true });

export function checkRemovals(removals: readonly ProposedRemoval[]): Result<void> {
  for (const removal of removals) {
    const checked = check(proposedRemovalSchema, removal);
    if (!checked.ok) {
      return checked;
    }
  }
  return ok(undefined);
}

export function proposeRemovals(library: Library, jobId: string, removals: readonly ProposedRemoval[]): Result<RemovalProposal> {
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
  const waiting = new Set(listRemovalSuggestions(library, { state: "pending" }).map((suggestion) => targetKey(suggestion.target)));
  const seen = new Set<string>();
  const at = library.now();
  const proposed: RemovalSuggestion<"pending">[] = [];
  const skipped: SkippedRemoval[] = [];
  for (const removal of removals) {
    const checked = check(removalFieldsSchema, { ...removal, id: library.newId(), jobId, proposedAt: at });
    if (!checked.ok) {
      return checked;
    }
    const key = targetKey(checked.value.target);
    const reason = missing(library, checked.value.target) ?? (waiting.has(key) ? "already-pending" : seen.has(key) ? "duplicate" : undefined);
    if (reason !== undefined) {
      skipped.push({ removal, reason });
      continue;
    }
    seen.add(key);
    proposed.push({ ...checked.value, state: "pending" });
  }
  transact(library, () => {
    for (const { state, ...fields } of proposed) {
      insertEntry(library, "removalSuggestions", fields.id, { ...fields, review: { state } });
    }
  });
  return ok({ proposed, skipped });
}

const paperGone = "Its paper was deleted";
const folderGone = "Its folder was deleted";

interface Waiting {
  readonly name: Collection;
  readonly id: string;
  readonly reason: string;
}

function leansOn(suggestion: AnyCollectionSuggestion, folders: ReadonlySet<string>): boolean {
  const { fromCollectionId, target } = suggestion;
  const into = target.kind === "existing" ? target.collectionId : target.parentId;
  return (fromCollectionId !== undefined && folders.has(fromCollectionId)) || (into !== undefined && folders.has(into));
}

function waitingOn(library: Library, removed: RemovalTarget, except: string): Waiting[] {
  const pendingChanges = listCollectionSuggestions(library, { state: "pending" });
  if (removed.kind === "paper") {
    return pendingChanges.filter((suggestion) => suggestion.paperId === removed.paperId).map(({ id }): Waiting => ({ name: "collectionSuggestions", id, reason: paperGone }));
  }
  const folders = new Set(getPaperCollection(library, removed.collectionId) === undefined ? [] : withDescendants(library, removed.collectionId));
  const changes = pendingChanges.filter((suggestion) => leansOn(suggestion, folders)).map(({ id }): Waiting => ({ name: "collectionSuggestions", id, reason: folderGone }));
  const removals = listRemovalSuggestions(library, { state: "pending" })
    .filter((suggestion) => suggestion.id !== except && suggestion.target.kind === "collection" && folders.has(suggestion.target.collectionId))
    .map(({ id }): Waiting => ({ name: "removalSuggestions", id, reason: folderGone }));
  return [...changes, ...removals];
}

export function verifyRemovalSuggestion(library: Library, suggestion: RemovalSuggestion<"pending">, by: Member): Result<RemovalSuggestion<"verified">> {
  const pending = pendingEntry(library, stored, removalFieldsSchema, suggestion.id, by);
  if (!pending.ok) {
    return pending;
  }
  const { fields } = pending.value;
  const review = { state: "verified" as const, verifiedBy: by.id, verifiedAt: library.now() };
  const waiting = waitingOn(library, fields.target, fields.id);
  transact(library, () => {
    for (const each of waiting) {
      entry(library, each.name, each.id)?.set("review", { state: "rejected", rejectedBy: by.id, rejectedAt: review.verifiedAt, reason: each.reason });
    }
    if (fields.target.kind === "paper") {
      removePaper(library, fields.target.paperId);
    } else {
      removePaperCollection(library, fields.target.collectionId);
    }
    pending.value.stored.set("review", review);
  });
  return ok(verified(fields, review));
}

export function rejectRemovalSuggestion(library: Library, suggestion: RemovalSuggestion<"pending">, by: Member, reason: string): Result<RemovalSuggestion<"rejected">> {
  const pending = pendingEntry(library, stored, removalFieldsSchema, suggestion.id, by);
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

export function getRemovalSuggestion(library: Library, id: string): AnyRemovalSuggestion | undefined {
  return readOneReviewed(library, stored, removalFieldsSchema, id);
}

export interface RemovalFilter {
  readonly jobId?: string;
  readonly state?: ReviewState;
}

export function listRemovalSuggestions(library: Library, filter: RemovalFilter = {}): AnyRemovalSuggestion[] {
  return readAllReviewed(library, stored, removalFieldsSchema)
    .filter((suggestion) => filter.jobId === undefined || suggestion.jobId === filter.jobId)
    .filter((suggestion) => filter.state === undefined || suggestion.state === filter.state)
    .sort(byTimeThenId((suggestion) => suggestion.proposedAt));
}

export function isPendingRemovalSuggestion(suggestion: AnyRemovalSuggestion): suggestion is RemovalSuggestion<"pending"> {
  return suggestion.state === "pending";
}
