import type * as Y from "yjs";
import type { z } from "zod";
import { reviewed, type Reviewed } from "./boundaries/reviewed";
import { requireMember } from "./members";
import { storedReviewSchema } from "./schemas";
import { entry, fail, ok, readAll, readEntry, type Collection, type Library } from "./store";
import type { Member, Result } from "./types";

export interface ReviewTarget {
  readonly name: Collection;
  readonly missing: "claim-not-found" | "candidate-not-found" | "suggestion-not-found" | "summary-not-found" | "cell-not-found";
}

export function readReviewed<Schema extends z.ZodType<object>>(schema: Schema, value: unknown): Reviewed<z.output<Schema>> | undefined {
  const fields = schema.safeParse(value);
  const review = storedReviewSchema.safeParse(typeof value === "object" && value !== null ? Reflect.get(value, "review") : undefined);
  return fields.success && review.success ? reviewed(fields.data, review.data) : undefined;
}

export function readOneReviewed<Schema extends z.ZodType<object>>(
  library: Library,
  target: ReviewTarget,
  schema: Schema,
  id: string,
): Reviewed<z.output<Schema>> | undefined {
  return readReviewed(schema, readEntry(library, target.name, id));
}

export function readAllReviewed<Schema extends z.ZodType<object>>(
  library: Library,
  target: ReviewTarget,
  schema: Schema,
): Reviewed<z.output<Schema>>[] {
  const items: Reviewed<z.output<Schema>>[] = [];
  for (const value of readAll(library, target.name)) {
    const item = readReviewed(schema, value);
    if (item !== undefined) {
      items.push(item);
    }
  }
  return items;
}

export interface PendingEntry<T> {
  readonly stored: Y.Map<unknown>;
  readonly fields: T;
}

export function pendingEntry<Schema extends z.ZodType<object>>(
  library: Library,
  target: ReviewTarget,
  schema: Schema,
  id: string,
  by: Member,
): Result<PendingEntry<z.output<Schema>>> {
  const member = requireMember(library, by.id);
  if (!member.ok) {
    return member;
  }
  const stored = entry(library, target.name, id);
  const fields = schema.safeParse(stored?.toJSON());
  const review = storedReviewSchema.safeParse(stored?.get("review"));
  if (stored === undefined || !fields.success || !review.success) {
    return fail(target.missing, `No readable item ${id}`);
  }
  if (review.data.state !== "pending") {
    return fail("already-reviewed", `Item ${id} is already ${review.data.state}`);
  }
  return ok({ stored, fields: fields.data });
}

export function rejection(library: Library, by: Member, reason: string): Result<{ state: "rejected"; rejectedBy: string; rejectedAt: string; reason: string }> {
  if (reason.trim().length === 0) {
    return fail("invalid-input", "A rejection needs a reason");
  }
  return ok({ state: "rejected", rejectedBy: by.id, rejectedAt: library.now(), reason });
}
