import type { Review, StoredReview } from "../types";

export type Reviewed<T> = (T & Review<"pending">) | (T & Review<"verified">) | (T & Review<"rejected">);

export function reviewed<T extends object>(fields: T, review: StoredReview): Reviewed<T> {
  return { ...fields, ...review } as Reviewed<T>;
}

export function verified<T extends object>(
  fields: T,
  review: Extract<StoredReview, { state: "verified" }>,
): T & Review<"verified"> {
  return { ...fields, ...review } as T & Review<"verified">;
}
