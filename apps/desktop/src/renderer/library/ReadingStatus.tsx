import type { ReadingStatus } from "../../shared/reading-status-api";
import type { ReadingStatusWriter } from "../hooks/use-reading-status";
import { Button } from "../ui";
import type { LibraryPaper } from "./papers";
import { readingChoices, readingLabel, readingOf, unreadLine } from "./reading-status";

const unreadOnlyKey = "kowhai.library.unread-only";

export function savedUnreadOnly(): boolean {
  try {
    return window.localStorage.getItem(unreadOnlyKey) === "true";
  } catch {
    return false;
  }
}

export function saveUnreadOnly(on: boolean): void {
  try {
    window.localStorage.setItem(unreadOnlyKey, String(on));
  } catch {
    return;
  }
}

export function ReadingMark({ status }: { readonly status: ReadingStatus }) {
  const label = readingLabel(status);
  return <span className={`reading-mark reading-mark-${status}`} role="img" aria-label={label} title={label} data-testid="library-row-reading" data-reading={status} />;
}

export function UnreadFilter({ papers, on, onToggle }: { readonly papers: readonly LibraryPaper[]; readonly on: boolean; readonly onToggle: (on: boolean) => void }) {
  return (
    <Button
      variant={on ? "primary" : "secondary"}
      size="sm"
      className="unread-filter"
      aria-pressed={on}
      title={unreadLine(papers)}
      data-testid="library-unread-filter"
      onClick={() => {
        onToggle(!on);
      }}
    >
      只看未讀
    </Button>
  );
}

export function ReadingStatusControl({ paper, writer }: { readonly paper: LibraryPaper; readonly writer: ReadingStatusWriter }) {
  const current = readingOf(paper);
  return (
    <>
      <p className="text-label">閱讀狀態</p>
      <div className="paper-detail-row reading-choices" role="group" aria-label="閱讀狀態" data-testid="paper-reading" data-reading={current}>
        {readingChoices.map((status) => (
          <Button
            key={status}
            variant={status === current ? "primary" : "secondary"}
            size="sm"
            aria-pressed={status === current}
            data-testid={`paper-reading-${status}`}
            onClick={() => {
              writer.set(paper.id, status);
            }}
          >
            {readingLabel(status)}
          </Button>
        ))}
      </div>
      <p className="paper-detail-source">開啟論文時會標成閱讀中，讀到最後一頁會標成已讀；你自己選的狀態不會被改掉。</p>
      {writer.error === null ? null : (
        <p className="paper-detail-source" role="alert" data-testid="paper-reading-error">
          {writer.error}
        </p>
      )}
    </>
  );
}
