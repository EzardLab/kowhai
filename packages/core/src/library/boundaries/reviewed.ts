import type { RejectedReview, Review, StoredReview } from "../types";

export type Reviewed<T> = (T & Review<"pending">) | (T & Review<"verified">) | (T & Review<"rejected">);

type StoredRejection = Extract<StoredReview, { state: "rejected" }>;

export function rejectedReview({ state, rejectedBy, rejectedAt, reason }: StoredRejection): RejectedReview {
  return { state, rejectedBy, rejectedAt, rejectionReason: reason };
}

export function reviewed<T extends object>(fields: T, review: StoredReview): Reviewed<T> {
  if (review.state === "rejected") {
    return { ...fields, ...rejectedReview(review) };
  }
  return { ...fields, ...review } as Reviewed<T>;
}

export function verified<T extends object>(
  fields: T,
  review: Extract<StoredReview, { state: "verified" }>,
): T & Review<"verified"> {
  return { ...fields, ...review } as T & Review<"verified">;
}
