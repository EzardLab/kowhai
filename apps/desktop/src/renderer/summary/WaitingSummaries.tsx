import type { WaitingSummary } from "../../shared/summaries";
import { ReviewBadge } from "../ui";
import { SummaryActions } from "./SummaryActions";
import "./summary.css";

export interface WaitingSummariesProps {
  readonly summaries: readonly WaitingSummary[] | null;
  readonly error: string | null;
}

export function WaitingSummaries({ summaries, error }: WaitingSummariesProps) {
  return (
    <section className="waiting-summaries" aria-label="等你確認的摘要" data-testid="waiting-summaries">
      <h1 className="text-title">AI 摘要</h1>
      {error === null ? null : (
        <p className="summary-error" role="alert">
          {error}
        </p>
      )}
      {summaries === null ? (
        <p className="summary-note">載入中…</p>
      ) : summaries.length === 0 ? (
        <p className="summary-note" data-testid="waiting-summaries-empty">
          沒有等你確認的摘要。
        </p>
      ) : (
        summaries.map((summary) => (
          <article key={summary.id} className="waiting-summary" data-testid="waiting-summary" data-paper={summary.paperId}>
            <div className="summary-head">
              <h2 className="text-paper-title">{summary.title}</h2>
              <ReviewBadge state="pending">待確認</ReviewBadge>
            </div>
            <p className="summary-text text-body" data-testid="summary-text">
              {summary.text}
            </p>
            <SummaryActions summaryId={summary.id} text={summary.text} />
          </article>
        ))
      )}
    </section>
  );
}
