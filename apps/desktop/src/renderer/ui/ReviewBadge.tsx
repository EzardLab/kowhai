import type { ReactNode } from "react";
import { classes } from "./classes";

export type ReviewState = "pending" | "confirmed" | "rejected";

export interface ReviewBadgeProps {
  readonly state: ReviewState;
  readonly children: ReactNode;
}

export function ReviewBadge({ state, children }: ReviewBadgeProps) {
  return (
    <span className={classes("k-review-badge", `k-review-badge-${state}`)} data-state={state}>
      {children}
    </span>
  );
}
