import { usePaperSummaries } from "../hooks/use-paper-summaries";
import { useWriteSummary } from "../hooks/use-write-summary";
import { queuedLine } from "../tasks/job-status";
import { Button, ReviewBadge } from "../ui";
import { SummaryActions } from "./SummaryActions";
import { summaryCard, summaryReportLine } from "./summary-card";
import "./summary.css";

export interface PaperSummaryCardProps {
  readonly paperId: string;
  readonly hasPdf: boolean;
  readonly testId: string;
}

export function PaperSummaryCard({ paperId, hasPdf, testId }: PaperSummaryCardProps) {
  const summaries = usePaperSummaries(paperId);
  const writer = useWriteSummary();
  const card = summaryCard({ summaries, paperId, hasPdf, status: writer.status(paperId) });
  const report = writer.reports.get(paperId) ?? null;

  return (
    <section className="summary-card" aria-label="AI 摘要" data-testid={testId} data-state={card.kind}>
      <div className="summary-head">
        <span className="text-label">AI 摘要</span>
        {card.kind === "pending" ? <ReviewBadge state="pending">待確認</ReviewBadge> : null}
        {card.kind === "confirmed" && card.edited ? <span className="summary-note">你改寫過</span> : null}
      </div>
      {card.kind === "none" ? (
        <>
          <div className="summary-actions">
            <Button
              variant="secondary"
              size="sm"
              data-testid="summary-write"
              disabled={card.why !== null}
              onClick={() => {
                void writer.write(paperId);
              }}
            >
              請 AI 寫摘要
            </Button>
          </div>
          {card.why === null ? null : (
            <p className="summary-note" data-testid="summary-why">
              {card.why}
            </p>
          )}
        </>
      ) : null}
      {card.kind === "running" || card.kind === "queued" ? (
        <div className="summary-actions">
          <span className="summary-note" role="status" data-testid={card.kind === "running" ? "summary-running" : "summary-queued"}>
            {card.kind === "running" ? "AI 正在讀這篇論文，寫三句摘要…" : queuedLine(card.place)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            data-testid="summary-cancel"
            onClick={() => {
              void writer.stop(card.id);
            }}
          >
            停止
          </Button>
        </div>
      ) : null}
      {card.kind === "pending" || card.kind === "confirmed" ? (
        <p className="summary-text text-body" data-testid="summary-text">
          {card.text}
        </p>
      ) : null}
      {card.kind === "pending" ? <SummaryActions key={card.id} summaryId={card.id} text={card.text} /> : null}
      {report === null || card.kind === "running" || card.kind === "queued" ? null : (
        <p className="summary-note" role="status" data-testid="summary-report" data-ok={report.ok}>
          {summaryReportLine(report)}
        </p>
      )}
      {writer.error === null ? null : (
        <p className="summary-error" role="alert" data-testid="summary-error">
          {writer.error}
        </p>
      )}
    </section>
  );
}
