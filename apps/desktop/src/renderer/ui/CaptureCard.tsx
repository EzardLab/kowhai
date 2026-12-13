import type { ReactNode } from "react";
import { classes } from "./classes";
import { ReviewBadge, type ReviewState } from "./ReviewBadge";

export interface CaptureSource {
  readonly quote: string;
  readonly where: string;
}

export interface CaptureCardProps {
  readonly field: string;
  readonly value: ReactNode;
  readonly state: ReviewState;
  readonly stateLabel: string;
  readonly source?: CaptureSource;
  readonly actions?: ReactNode;
}

export function CaptureCard({ field, value, state, stateLabel, source, actions }: CaptureCardProps) {
  return (
    <section className={classes("k-capture", `k-capture-${state}`)} data-state={state} aria-label={field}>
      <header className="k-capture-head">
        <span className="k-capture-field">{field}</span>
        <ReviewBadge state={state}>{stateLabel}</ReviewBadge>
      </header>
      <div className="k-capture-value">{value}</div>
      {source === undefined ? null : (
        <figure className="k-capture-source">
          <blockquote>{source.quote}</blockquote>
          <figcaption>{source.where}</figcaption>
        </figure>
      )}
      {actions === undefined ? null : <footer className="k-capture-actions">{actions}</footer>}
    </section>
  );
}
