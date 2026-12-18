import { useRef, useState } from "react";
import type { ExtractClaimsState } from "../hooks/use-extract-claims";
import { useDismiss } from "../hooks/use-dismiss";
import { useNarrowWindow } from "../hooks/use-narrow-window";
import { EmptyState } from "../shell/EmptyState";
import { Button, IconButton, ReaderMark, ReviewBadge, Tag, TextField } from "../ui";
import { extractButton, extractionLine } from "./claims-extraction";
import { PaperTable } from "./PaperTable";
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
  readonly papers: readonly LibraryPaper[];
  readonly collectionName?: string;
  readonly emptyText?: string;
  readonly loadError?: string | null;
  readonly onOpenReader: () => void;
  readonly onOpenPaper: (paper: LibraryPaper) => void;
  readonly claims?: ExtractClaimsState;
  readonly onOpenReview?: () => void;
}

function ClaimsSection({ paper, claims, onOpenReview }: { readonly paper: LibraryPaper; readonly claims: ExtractClaimsState; readonly onOpenReview: (() => void) | undefined }) {
  const button = extractButton({ hasPdf: paper.hasPdf, running: claims.running, paperId: paper.id });
  const report = claims.report?.paperId === paper.id ? claims.report : null;
  return (
    <>
      <p className="text-label">AI 論點</p>
      <div className="paper-detail-row">
        {button.kind === "running-here" ? (
          <>
            <span className="paper-detail-source" role="status" data-testid="paper-claims-running">
              AI 正在讀這篇論文…
            </span>
            <Button
              variant="secondary"
              size="sm"
              data-testid="paper-claims-cancel"
              onClick={() => {
                void claims.cancel();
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
          <Button variant="primary" size="sm" data-testid="paper-claims-review" onClick={onOpenReview}>
            到「待確認」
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
}: {
  readonly paper: LibraryPaper | undefined;
  readonly onOpenPaper: (paper: LibraryPaper) => void;
  readonly claims: ExtractClaimsState | undefined;
  readonly onOpenReview: (() => void) | undefined;
}) {
  if (paper === undefined) {
    return <p className="panel-empty">選一篇論文，這裡會顯示它的資料、標註和待確認的 AI 擷取。</p>;
  }
  const source = [paper.authors, paper.venue, paper.year === undefined ? undefined : String(paper.year)]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <div className="paper-detail" data-testid="paper-detail">
      <p className="text-paper-title paper-detail-title">{paper.title}</p>
      <p className="paper-detail-source">{source}</p>
      {paper.doi === undefined ? null : <p className="text-mono paper-detail-doi">{paper.doi}</p>}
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
      {claims === undefined ? null : <ClaimsSection paper={paper} claims={claims} onOpenReview={onOpenReview} />}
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

export function LibraryScreen({ papers, collectionName, emptyText, loadError = null, onOpenReader, onOpenPaper, claims, onOpenReview }: LibraryScreenProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sort, setSort] = useState(savedSort);
  const shown = sortPapers(matchPapers(papers, query), sort);
  const selected = papers.find((paper) => paper.id === selectedId);
  const narrow = useNarrowWindow();
  const [detailOpen, setDetailOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const overlay = narrow && detailOpen && selected !== undefined;
  useDismiss(overlay, panelRef, () => {
    setDetailOpen(false);
  });

  return (
    <section className="screen library-screen" aria-label="書庫" data-testid="library-screen">
      <div className="library-list">
        <div className="screen-head">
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
            <Button variant="primary" data-testid="library-open-pdf" onClick={onOpenReader}>
              開啟 PDF
            </Button>
          </div>
          {loadError === null ? null : (
            <p className="sync-error" role="alert" data-testid="library-error">
              讀不到書庫：{loadError}
            </p>
          )}
          {papers.length === 0 ? null : (
            <TextField
              label="搜尋"
              placeholder="標題、作者、DOI 或標籤"
              value={query}
              data-testid="library-search"
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
          )}
        </div>
        {papers.length === 0 && collectionName !== undefined ? (
          <p className="library-no-match" data-testid="collection-empty">
            {emptyText ?? "這個資料夾裡還沒有論文。到「全部論文」把論文拖進左邊的資料夾，或在論文上按右鍵加入。"}
          </p>
        ) : papers.length === 0 ? (
          <div className="library-empty">
            <EmptyState
              title="書庫還沒有論文"
              testId="library-empty"
              actions={
                <Button variant="primary" onClick={onOpenReader}>
                  開啟 PDF 來讀
                </Button>
              }
            >
              之後可以用 DOI、arXiv 編號、PDF 或 Zotero 匯出檔把論文加進來。現在可以先開一個 PDF 來讀和標註。
            </EmptyState>
          </div>
        ) : shown.length === 0 ? (
          <p className="library-no-match" data-testid="library-no-match">
            沒有符合「{query.trim()}」的論文。
          </p>
        ) : (
          <PaperTable
            papers={shown}
            sort={sort}
            selectedId={selectedId}
            onSort={(key) => {
              const next = nextSort(sort, key);
              setSort(next);
              saveSort(next);
            }}
            onSelect={(paper) => {
              setSelectedId(paper.id);
              setDetailOpen(true);
            }}
          />
        )}
      </div>
      {narrow && !overlay ? null : (
        <aside ref={panelRef} className="panel library-detail" aria-label="選中的論文" data-overlay={overlay} data-testid="library-detail">
          <div className="panel-head">
            <span className="text-label">選中的論文</span>
            {overlay ? (
              <IconButton
                icon="close"
                label="關閉論文資訊"
                className="library-detail-close"
                data-testid="library-detail-close"
                onClick={() => {
                  setDetailOpen(false);
                }}
              />
            ) : null}
          </div>
          <div className="panel-body">
            <PaperDetail paper={selected} onOpenPaper={onOpenPaper} claims={claims} onOpenReview={onOpenReview} />
          </div>
        </aside>
      )}
    </section>
  );
}
