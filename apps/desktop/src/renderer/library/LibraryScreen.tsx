import { useRef, useState } from "react";
import type { PaperDetailsBridge } from "../../shared/paper-details-api";
import { useDoubleClickOpen } from "../hooks/use-double-click-open";
import type { ExtractClaimsState } from "../hooks/use-extract-claims";
import type { ReadingStatusWriter } from "../hooks/use-reading-status";
import { PaperCitationActions } from "../citations/PaperCitationActions";
import { useLibraryKeys } from "../hooks/use-library-keys";
import { PaperNote } from "../notes/PaperNote";
import { Button, ReaderMark, ReviewBadge, Tag, TextField } from "../ui";
import { AttachPdf, type AttachPdfHandler } from "./AttachPdf";
import { queuedLine } from "../tasks/job-status";
import { extractButton, extractionLine } from "./claims-extraction";
import type { ImportField } from "./first-run";
import { FirstRun } from "./FirstRun";
import { clickRow, keyOutcome } from "./library-keys";
import type { LibraryView } from "./library-view";
import { PaperDetails } from "./PaperDetails";
import { PaperTable } from "./PaperTable";
import { ReadingStatusControl, savedUnreadOnly, saveUnreadOnly, UnreadFilter } from "./ReadingStatus";
import { noMatchLine, onlyUnread } from "./reading-status";
import { RelatedPapers } from "./RelatedPapers";
import { PaperSummaryCard } from "../summary/PaperSummaryCard";
import { defaultSort, formatSort, matchPapers, nextSort, parseSort, sortPapers, summarizeLibrary, type LibraryPaper, type PaperSort } from "./papers";

const sortStorageKey = "kowhai.library.sort";

function savedSort(): PaperSort {
  try {
    return parseSort(window.localStorage.getItem(sortStorageKey));
  } catch {
    return defaultSort;
  }
}

function saveSort(sort: PaperSort): void {
  try {
    window.localStorage.setItem(sortStorageKey, formatSort(sort));
  } catch {
    return;
  }
}

export interface LibraryScreenProps {
  readonly view: LibraryView;
  readonly onView: (view: LibraryView) => void;
  readonly papers: readonly LibraryPaper[];
  readonly collectionName?: string;
  readonly emptyText?: string;
  readonly loadError?: string | null;
  readonly onPickPdf: () => void;
  readonly onOpenPaper: (paper: LibraryPaper) => void;
  readonly claims?: ExtractClaimsState;
  readonly onOpenReview?: (paperId: string) => void;
  readonly noted?: ReadonlySet<string>;
  readonly onShowReader?: () => void;
  readonly reading?: ReadingStatusWriter;
  readonly onImport?: (field: ImportField) => void;
  readonly onAttachPdf?: AttachPdfHandler;
  readonly details?: PaperDetailsBridge;
}

const noNotes: ReadonlySet<string> = new Set();

function ClaimsSection({ paper, claims, onOpenReview }: { readonly paper: LibraryPaper; readonly claims: ExtractClaimsState; readonly onOpenReview: ((paperId: string) => void) | undefined }) {
  const button = extractButton({ hasPdf: paper.hasPdf, status: claims.status(paper.id) });
  const report = claims.reports.get(paper.id) ?? null;
  return (
    <>
      <p className="text-label">AI 論點</p>
      <div className="paper-detail-row">
        {button.kind === "running-here" || button.kind === "queued-here" ? (
          <>
            <span className="paper-detail-source" role="status" data-testid={button.kind === "running-here" ? "paper-claims-running" : "paper-claims-queued"}>
              {button.kind === "running-here" ? "AI 正在讀這篇論文…" : queuedLine(button.place)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              data-testid="paper-claims-cancel"
              onClick={() => {
                void claims.stop(button.id);
              }}
            >
              停止
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            data-testid="paper-extract-claims"
            disabled={button.kind === "disabled"}
            onClick={() => {
              void claims.extract(paper.id);
            }}
          >
            請 AI 擷取論點
          </Button>
        )}
      </div>
      {button.kind === "disabled" ? (
        <p className="paper-detail-source" data-testid="paper-claims-why">
          {button.why}
        </p>
      ) : null}
      {report === null ? null : (
        <p className="paper-detail-source" role="status" data-testid="paper-claims-report" data-ok={report.ok}>
          {extractionLine(report)}
        </p>
      )}
      {report?.ok === true && report.proposed > 0 && onOpenReview !== undefined ? (
        <div className="paper-detail-row">
          <Button variant="primary" size="sm" data-testid="paper-claims-review" onClick={() => { onOpenReview(paper.id); }}>
            去確認
          </Button>
        </div>
      ) : null}
      {claims.error === null ? null : (
        <p className="paper-detail-source" role="alert" data-testid="paper-claims-error">
          {claims.error}
        </p>
      )}
    </>
  );
}

function PaperDetail({
  paper,
  onOpenPaper,
  claims,
  onOpenReview,
  onShowReader,
  reading,
  onAttachPdf,
  details,
}: {
  readonly paper: LibraryPaper;
  readonly onOpenPaper: (paper: LibraryPaper) => void;
  readonly claims: ExtractClaimsState | undefined;
  readonly onOpenReview: ((paperId: string) => void) | undefined;
  readonly onShowReader: (() => void) | undefined;
  readonly reading: ReadingStatusWriter | undefined;
  readonly onAttachPdf: AttachPdfHandler | undefined;
  readonly details: PaperDetailsBridge | undefined;
}) {
  return (
    <div className="paper-detail" data-testid="paper-detail">
      <PaperDetails key={paper.id} paper={paper} source={details} />
      {paper.tags.length === 0 ? null : (
        <div className="paper-detail-row">
          {paper.tags.map((tag) => (
            <Tag key={tag}>{tag}</Tag>
          ))}
        </div>
      )}
      <p className="paper-detail-source" data-testid="paper-pdf" data-pdf={paper.hasPdf}>
        {paper.hasPdf ? "有 PDF" : "僅書目，沒有 PDF"}
      </p>
      {onAttachPdf === undefined ? null : <AttachPdf key={paper.id} paperId={paper.id} hasPdf={paper.hasPdf} onAttach={onAttachPdf} />}
      <div className="paper-detail-row">
        <Button
          variant="primary"
          size="sm"
          data-testid="paper-read"
          onClick={() => {
            onOpenPaper(paper);
          }}
        >
          開始閱讀
        </Button>
      </div>
      {reading === undefined ? null : <ReadingStatusControl paper={paper} writer={reading} />}
      <PaperCitationActions paperId={paper.id} />
      {onShowReader === undefined ? null : (
        <>
          <p className="text-label">筆記</p>
          <section className="paper-note" aria-label="這篇論文的筆記" data-testid="paper-note">
            <PaperNote key={paper.id} paperId={paper.id} hint="在這裡寫這篇論文的筆記。閱讀時，筆記在右邊的側欄。" onShowReader={onShowReader} />
          </section>
        </>
      )}
      <PaperSummaryCard key={`summary-${paper.id}`} paperId={paper.id} hasPdf={paper.hasPdf} testId="paper-summary" />
      {claims === undefined ? null : <ClaimsSection paper={paper} claims={claims} onOpenReview={onOpenReview} />}
      <RelatedPapers paperId={paper.id} />
      <p className="text-label">標註</p>
      <div className="paper-detail-row">
        <ReaderMark reader="person" label={`我 ${paper.personCount} 個`} />
        <ReaderMark reader="agent" label={`AI ${paper.agentCount} 個`} />
      </div>
      {paper.pendingCount === 0 ? null : (
        <div className="paper-detail-row">
          <ReviewBadge state="pending">{`${paper.pendingCount} 筆 AI 擷取待確認`}</ReviewBadge>
        </div>
      )}
    </div>
  );
}

export function LibraryScreen({ view, onView, papers, collectionName, emptyText, loadError = null, onPickPdf, onOpenPaper, claims, onOpenReview, noted = noNotes, onShowReader, reading, onImport, onAttachPdf, details }: LibraryScreenProps) {
  const { query, selectedId } = view;
  const [sort, setSort] = useState(savedSort);
  const [unreadOnly, setUnreadOnly] = useState(savedUnreadOnly);
  const shown = sortPapers(matchPapers(onlyUnread(papers, unreadOnly), query), sort);
  const selected = papers.find((paper) => paper.id === selectedId);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const searchArea = useRef<HTMLDivElement>(null);
  const openPaper = (paper: LibraryPaper) => {
    onView({ ...view, selectedId: paper.id });
    onOpenPaper(paper);
  };
  const openOnDoubleClick = useDoubleClickOpen((paperId) => {
    const paper = papers.find((each) => each.id === paperId);
    if (paper !== undefined) {
      openPaper(paper);
    }
  });
  useLibraryKeys(papers.length > 0, (key) => {
    const search = searchArea.current?.querySelector<HTMLInputElement>('[data-testid="library-search"]');
    const outcome = keyOutcome(key, { view, ids: shown.map((paper) => paper.id), detailsOpen });
    if (key === "escape" && search instanceof HTMLInputElement && document.activeElement === search) {
      search.blur();
    }
    switch (outcome.kind) {
      case "view":
        setDetailsOpen(outcome.detailsOpen);
        onView(outcome.view);
        return;
      case "open": {
        const paper = shown.find((shownPaper) => shownPaper.id === outcome.paperId);
        if (paper !== undefined) {
          openPaper(paper);
        }
        return;
      }
      case "search":
        search?.focus();
        return;
      case "none":
        return;
    }
  });

  return (
    <section className="screen library-screen" aria-label="書庫" data-testid="library-screen">
      <div className="library-list" {...openOnDoubleClick}>
        <div className="screen-head" ref={searchArea}>
          <div className="screen-head-top">
            <div className="screen-head-grow">
              <h1 className="text-title" data-testid="library-title">
                {collectionName ?? "全部論文"}
              </h1>
              <p className="screen-head-summary">
                <span data-testid="library-summary">{summarizeLibrary(papers)}</span>
                {papers.length > 0 && sort.key === "added" ? (
                  <span className="library-order" data-testid="library-order">
                    {sort.direction === "desc" ? "，最近加入的在前" : "，最早加入的在前"}
                  </span>
                ) : null}
              </p>
            </div>
            <Button variant="primary" data-testid="library-open-pdf" onClick={onPickPdf}>
              開啟 PDF
            </Button>
          </div>
          {loadError === null ? null : (
            <p className="sync-error" role="alert" data-testid="library-error">
              讀不到書庫：{loadError}
            </p>
          )}
          {papers.length === 0 ? null : (
            <div className="library-search-row">
              <TextField
                label="搜尋"
                placeholder="標題、作者、DOI 或標籤"
                value={query}
                data-testid="library-search"
                onChange={(event) => {
                  onView({ ...view, query: event.target.value });
                }}
              />
              <UnreadFilter
                papers={papers}
                on={unreadOnly}
                onToggle={(on) => {
                  setUnreadOnly(on);
                  saveUnreadOnly(on);
                }}
              />
            </div>
          )}
        </div>
        {papers.length === 0 && collectionName !== undefined ? (
          <p className="library-no-match" data-testid="collection-empty">
            {emptyText ?? "這個資料夾裡還沒有論文。到「全部論文」把論文拖進左邊的資料夾，或在論文上按右鍵加入。"}
          </p>
        ) : papers.length === 0 ? (
          <div className="library-empty">
            <FirstRun onPickPdf={onPickPdf} onImport={onImport} />
          </div>
        ) : shown.length === 0 ? (
          <p className="library-no-match" data-testid="library-no-match">
            {noMatchLine(query, unreadOnly)}
          </p>
        ) : (
          <PaperTable
            papers={shown}
            noted={noted}
            sort={sort}
            selectedId={selectedId}
            detail={selected === undefined || !detailsOpen ? null : <PaperDetail paper={selected} onOpenPaper={onOpenPaper} claims={claims} onOpenReview={onOpenReview} onShowReader={onShowReader} reading={reading} onAttachPdf={onAttachPdf} details={details} />}
            onSort={(key) => {
              const next = nextSort(sort, key);
              setSort(next);
              saveSort(next);
            }}
            onSelect={(paper) => {
              const next = clickRow({ selectedId, detailsOpen }, paper.id);
              setDetailsOpen(next.detailsOpen);
              onView({ ...view, selectedId: next.selectedId });
            }}
          />
        )}
      </div>
    </section>
  );
}
