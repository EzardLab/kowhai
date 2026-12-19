import { useState } from "react";
import type { ReviewPaper } from "../../shared/review";
import { useClassify } from "../hooks/use-classify";
import { useReview } from "../hooks/use-review";
import { readerJumps } from "../reader/reader-jump";
import { EmptyState } from "../shell/EmptyState";
import { ClaimList } from "./ClaimList";
import { FolderSuggestions } from "./FolderSuggestions";
import { nextPlace, reviewProgress, shownPlace, type ReviewPlace } from "./review-view";

interface QueueItemProps {
  readonly label: string;
  readonly count: number;
  readonly current: boolean;
  readonly testId: string;
  readonly onPick: () => void;
}

function QueueItem({ label, count, current, testId, onPick }: QueueItemProps) {
  return (
    <li>
      <button type="button" className="review-queue-item" aria-current={current ? "true" : undefined} data-testid={testId} title={label} onClick={onPick}>
        <span className="review-queue-label">{label}</span>
        <span className="review-queue-count">{count}</span>
      </button>
    </li>
  );
}

interface QueueProps {
  readonly papers: readonly ReviewPaper[];
  readonly pendingFolders: number;
  readonly place: ReviewPlace | null;
  readonly onPick: (place: ReviewPlace) => void;
}

function Queue({ papers, pendingFolders, place, onPick }: QueueProps) {
  return (
    <nav className="review-queue" aria-label="待確認的項目" data-testid="review-queue">
      {papers.length === 0 ? null : (
        <div>
          <h2 className="text-label">論文裡的論點</h2>
          <ul>
            {papers.map((paper) => (
              <QueueItem
                key={paper.id}
                label={paper.title}
                count={reviewProgress(paper).pending}
                current={place?.kind === "paper" && place.paperId === paper.id}
                testId="review-paper-tab"
                onPick={() => {
                  onPick({ kind: "paper", paperId: paper.id });
                }}
              />
            ))}
          </ul>
        </div>
      )}
      <div>
        <h2 className="text-label">整理書庫</h2>
        <ul>
          <QueueItem
            label="資料夾變更"
            count={pendingFolders}
            current={place?.kind === "folders"}
            testId="review-tab-folders"
            onPick={() => {
              onPick({ kind: "folders" });
            }}
          />
        </ul>
      </div>
    </nav>
  );
}

function ErrorLine({ error }: { readonly error: string | null }) {
  return error === null ? null : (
    <p className="review-error" role="alert" data-testid="review-error">
      {error}
    </p>
  );
}

export function ReviewScreen({ onOpenReader }: { readonly onOpenReader: () => void }) {
  const { papers, error, confirm, reject } = useReview();
  const folders = useClassify();
  const [chosen, setChosen] = useState<ReviewPlace | null>(null);
  const known = papers ?? [];
  const pendingFolders = folders.suggestions?.length ?? 0;
  const place = shownPlace(chosen, known, pendingFolders);
  const paper = place?.kind === "paper" ? known.find((each) => each.id === place.paperId) : undefined;
  const next = nextPlace(known, pendingFolders);
  const staying = <T,>(action: () => T): T => {
    setChosen(place);
    return action();
  };

  const content = () => {
    if (place?.kind === "folders") {
      return (
        <FolderSuggestions
          suggestions={folders.suggestions}
          error={folders.error}
          accept={(ids) => staying(() => folders.accept(ids))}
          reject={(id, reason) => staying(() => folders.reject(id, reason))}
        />
      );
    }
    if (paper !== undefined) {
      return (
        <>
          <header className="review-head">
            <h1 className="text-title review-paper-title" data-testid="review-title">
              {paper.title}
            </h1>
            <p className="k-list-meta">
              <span data-testid="review-count">{`${String(reviewProgress(paper).pending)} 個待確認`}</span>
              {`，共 ${String(paper.claims.length)} 個論點`}
            </p>
          </header>
          <ErrorLine error={error} />
          <ClaimList
            key={paper.id}
            paper={paper}
            confirm={(id, text) => staying(() => confirm(id, text))}
            reject={(id, reason) => staying(() => reject(id, reason))}
            onOpenPage={(claim) => {
              onOpenReader();
              readerJumps.request({ paperId: paper.id, paperTitle: paper.title, page: claim.page - 1 });
            }}
            onNext={
              next === null
                ? null
                : () => {
                    setChosen(next);
                  }
            }
          />
        </>
      );
    }
    if (papers === null) {
      return error === null ? <p className="k-list-meta">載入中…</p> : <ErrorLine error={error} />;
    }
    return (
      <EmptyState testId="review-empty" title="沒有要確認的項目">
        在書庫打開一篇論文，按「請 AI 擷取論點」，找到的論點會出現在這裡，等你逐一確認、改寫或退回。
      </EmptyState>
    );
  };

  return (
    <section className="screen review-screen" aria-label="待確認" data-testid="review-screen">
      <div className="review-layout">
        <Queue papers={known} pendingFolders={pendingFolders} place={place} onPick={setChosen} />
        <div className="review-main">{content()}</div>
      </div>
    </section>
  );
}
