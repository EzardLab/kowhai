import { useRelatedPapers } from "../hooks/use-related-papers";
import { queuedLine } from "../tasks/job-status";
import { Button, ReviewBadge } from "../ui";
import { inLibraryRows, relatedButton, relatedLine } from "./related-papers";

export function RelatedPapers({ paperId }: { readonly paperId: string }) {
  const related = useRelatedPapers();
  const button = relatedButton(related.status(paperId));
  const report = related.reports.get(paperId);
  const error = related.errors.get(paperId);
  const known = report === undefined ? [] : inLibraryRows(report);
  return (
    <section className="paper-related" aria-label="相關論文" data-testid="paper-related">
      <p className="text-label">相關論文</p>
      <div className="paper-detail-row">
        {button.kind !== "ready" ? (
          <>
            <span className="paper-detail-source" role="status" data-testid={button.kind === "running-here" ? "paper-related-running" : "paper-related-queued"}>
              {button.kind === "running-here" ? "AI 正在找相關論文…" : queuedLine(button.place)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              data-testid="paper-related-cancel"
              onClick={() => {
                void related.stop(paperId, button.id);
              }}
            >
              停止
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            data-testid="paper-find-related"
            onClick={() => {
              void related.find(paperId);
            }}
          >
            找相關論文
          </Button>
        )}
      </div>
      {report === undefined ? null : (
        <p className="paper-detail-source" role="status" data-testid="paper-related-report" data-ok={report.ok}>
          {relatedLine(report)}
        </p>
      )}
      {known.length === 0 ? null : (
        <ul className="paper-related-known" data-testid="paper-related-known">
          {known.map((row) => (
            <li key={row.doi ?? row.arxivId ?? row.title} className="paper-detail-row" data-testid="paper-related-in-library">
              <ReviewBadge state="confirmed">已在書庫</ReviewBadge>
              <span className="paper-detail-source">{row.title}</span>
            </li>
          ))}
        </ul>
      )}
      {error === undefined ? null : (
        <p className="paper-detail-source" role="alert" data-testid="paper-related-error">
          {error}
        </p>
      )}
    </section>
  );
}
