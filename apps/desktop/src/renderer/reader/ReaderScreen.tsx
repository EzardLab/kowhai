import {
  openAnnotatedReader,
  readingModeShortcutLabel,
  spreadAllowed,
  spreadModes,
  zoteroReaderPage,
  type AnnotatedReader,
  type SpreadMode,
  type StoredAnnotation,
  type UnsupportedAnnotation,
  type ViewMode,
} from "@kowhai/reader-bridge";
import { useRef, useState, type ChangeEvent, type SyntheticEvent } from "react";
import type { ReaderPaper } from "../../shared/reader";
import { useMediaQuery } from "../hooks/use-media-query";
import { usePaperRequests } from "../hooks/use-paper-requests";
import { useReaderJump } from "../hooks/use-reader-jump";
import { useReadingMode } from "../hooks/use-reading-mode";
import { scrollbarCss } from "../design/scrollbar";
import { annotationColorFor, describeAnnotation } from "../shell/annotation-view";
import type { LibraryPaper } from "../library/papers";
import { EmptyState } from "../shell/EmptyState";
import { PanelHandle } from "../shell/PanelHandle";
import { AnnotationItem, Button, IconButton, Tag, type IconName } from "../ui";
import { jumpFits, readerJumps, type ReaderJump } from "./reader-jump";
import { readerOpens, storedPaperNotice } from "./reader-open";
import { ReaderClaims } from "./ReaderClaims";
import { ReaderShelf } from "./ReaderShelf";
import { annotationSwatches, inReadingOrder, sha256Hex, storeFor, toStored } from "./reader-store";
import { layoutMemoryIn } from "./layout-memory";
import { closedNarrowChoice, narrowReaderQuery, readerFrame, toggledNarrowChoice } from "./reader-frame";
import { viewMemoryIn } from "./view-memory";

const readerViews = viewMemoryIn(window.localStorage);
const readerLayout = layoutMemoryIn(window.localStorage);

interface OpenedPdf {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly openedAt: number;
  readonly paper: ReaderPaper;
}

export interface ReaderScreenProps {
  readonly hidden: boolean;
  readonly authorName: string;
  readonly papersToReopen: readonly LibraryPaper[];
  readonly onOpened: (name: string, paperId: string) => void;
  readonly onReadingChange: (reading: boolean) => void;
}

const pickerId = "open-pdf";

function PdfPicker({ label, primary }: { readonly label: string; readonly primary: boolean }) {
  return (
    <label htmlFor={pickerId} className={`k-button k-button-${primary ? "primary" : "secondary"} k-button-sm reader-pick`}>
      {label}
    </label>
  );
}

interface AnnotationListProps {
  readonly annotations: readonly StoredAnnotation[];
  readonly needsRelocation: ReadonlySet<string>;
  readonly notFound: ReadonlySet<string>;
  readonly authorNameOf: (authorId: string) => string;
  readonly onRecolor: (id: string, color: string) => void;
  readonly onComment: (id: string, comment: string) => void;
  readonly onShow: (id: string) => void;
  readonly onRelocate: (id: string) => void;
  readonly onRemove: (id: string) => void;
}

function pageLabel(page: number): string {
  return `第 ${String(page + 1)} 頁`;
}

interface JumpBarProps {
  readonly jump: ReaderJump;
  readonly otherPaperOpen: boolean;
}

function JumpBar({ jump, otherPaperOpen }: JumpBarProps) {
  return (
    <div className="reader-jump" data-testid="reader-jump" role="status">
      <span className="reader-jump-text">
        要跳到「{jump.paperTitle}」{pageLabel(jump.page)}，請開啟這篇論文的 PDF。
        {otherPaperOpen ? "現在開著的是另一篇論文。" : ""}
      </span>
      <PdfPicker label="開啟這篇的 PDF" primary />
      <Button
        variant="quiet"
        size="sm"
        data-testid="reader-jump-cancel"
        onClick={() => {
          readerJumps.drop();
        }}
      >
        取消
      </Button>
    </div>
  );
}

const spreadChoices: readonly { readonly mode: SpreadMode; readonly label: string; readonly icon: IconName; readonly testId: string }[] = [
  { mode: spreadModes.single, label: "單頁", icon: "pageSingle", testId: "reader-spread-single" },
  { mode: spreadModes.double, label: "雙頁", icon: "pageDouble", testId: "reader-spread-double" },
];

interface ViewControlsProps {
  readonly mode: ViewMode | null;
  readonly onSpread: (mode: SpreadMode) => void;
  readonly onMore: () => void;
}

function ViewControls({ mode, onSpread, onMore }: ViewControlsProps) {
  const spreads = mode !== null && spreadAllowed(mode.scroll);
  return (
    <div className="reader-bar-view" role="group" aria-label="檢視" data-testid="reader-view">
      {spreadChoices.map((choice) => {
        const on = mode?.spread === choice.mode;
        return (
          <IconButton
            key={choice.mode}
            icon={choice.icon}
            label={choice.label}
            aria-pressed={on}
            disabled={!spreads}
            data-testid={choice.testId}
            onClick={() => {
              onSpread(choice.mode);
            }}
          />
        );
      })}
      <IconButton icon="viewOptions" label="更多檢視" hint="捲動、縮放、分割畫面和主題" disabled={mode === null} data-testid="reader-view-more" onClick={onMore} />
    </div>
  );
}

function AnnotationList({ annotations, needsRelocation, notFound, authorNameOf, onRecolor, onComment, onShow, onRelocate, onRemove }: AnnotationListProps) {
  if (annotations.length === 0) {
    return <p className="panel-empty">在左邊的論文上選取文字，就會在這裡出現標註。</p>;
  }
  return (
    <ul className="annotation-list" data-testid="annotation-events">
      {annotations.map((annotation) => {
        const view = describeAnnotation({ type: annotation.kind, pageLabel: String(annotation.page + 1), text: annotation.kind === "text" ? annotation.comment : (annotation.quote?.exact ?? "") });
        const lost = needsRelocation.has(annotation.id);
        const missing = lost && notFound.has(annotation.id);
        return (
          <li
            key={annotation.id}
            data-testid="annotation-event"
            data-id={annotation.id}
            data-type={annotation.kind}
            data-page={String(annotation.page + 1)}
            data-color={annotation.color}
            data-relocate={missing ? "missing" : lost ? "yes" : "no"}
          >
            <AnnotationItem
              color={annotationColorFor(annotation.color)}
              reader="person"
              author={authorNameOf(annotation.authorId)}
              page={`${view.kind} · ${view.page}`}
              quote={view.quote}
              {...(lost ? { status: <Tag tone="danger">{missing ? "找不到這段文字" : "需重新定位"}</Tag> } : {})}
            />
            <div className="annotation-actions">
              <IconButton
                icon="goTo"
                label={`前往${view.page}的這個標註`}
                data-testid="annotation-go"
                onClick={() => {
                  onShow(annotation.id);
                }}
              />
              {lost && !missing ? (
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="annotation-relocate"
                  aria-label="用文字在論文裡重新找到這個標註"
                  onClick={() => {
                    onRelocate(annotation.id);
                  }}
                >
                  重新定位
                </Button>
              ) : null}
              {annotationSwatches.map((swatch) => (
                <button
                  key={swatch.color}
                  type="button"
                  className="annotation-swatch"
                  data-testid="annotation-color"
                  data-color={swatch.color}
                  aria-label={`改成${swatch.label}`}
                  aria-pressed={swatch.color === annotation.color}
                  style={{ backgroundColor: swatch.color }}
                  onClick={() => {
                    onRecolor(annotation.id, swatch.color);
                  }}
                />
              ))}
              <IconButton
                icon="trash"
                tone="danger"
                label="刪除這個標註"
                className="annotation-delete"
                data-testid="annotation-delete"
                onClick={() => {
                  onRemove(annotation.id);
                }}
              />
            </div>
            <label className="annotation-comment">
              <span className="visually-hidden">註解</span>
              <textarea
                key={`${annotation.id}-${annotation.comment}`}
                data-testid="annotation-comment"
                rows={2}
                placeholder={annotation.kind === "text" ? "文字框的文字…" : "寫註解…"}
                defaultValue={annotation.comment}
                onBlur={(event) => {
                  const comment = event.currentTarget.value.trim();
                  if (comment !== annotation.comment) {
                    onComment(annotation.id, comment);
                  }
                }}
              />
            </label>
          </li>
        );
      })}
    </ul>
  );
}

const platform = window.kowhai.platform;
const readingShortcut = readingModeShortcutLabel(platform);

export function ReaderScreen({ hidden, authorName, papersToReopen, onOpened, onReadingChange }: ReaderScreenProps) {
  const [pdf, setPdf] = useState<OpenedPdf | null>(null);
  const [annotations, setAnnotations] = useState<readonly StoredAnnotation[]>([]);
  const [needsRelocation, setNeedsRelocation] = useState<ReadonlySet<string>>(new Set());
  const [notFound, setNotFound] = useState<ReadonlySet<string>>(new Set());
  const [unsupported, setUnsupported] = useState<readonly UnsupportedAnnotation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [panelOpen, setPanelOpen] = useState(() => readerLayout.current().panelOpen);
  const [readingMode, setReadingMode] = useState(() => readerLayout.current().readingMode);
  const narrow = useMediaQuery(narrowReaderQuery);
  const [narrowChoice, setNarrowChoice] = useState(closedNarrowChoice);
  const [wasNarrow, setWasNarrow] = useState(narrow);
  if (narrow !== wasNarrow) {
    setWasNarrow(narrow);
    setNarrowChoice(closedNarrowChoice);
  }
  const frame = readerFrame({ pdfOpen: pdf !== null, narrow, readingMode, panelOpen, narrowChoice });
  const reading = frame.reading;
  const [viewMode, setViewMode] = useState<ViewMode | null>(null);
  const reader = useRef<AnnotatedReader | null>(null);
  const latestOpening = useRef(0);
  const [ready, setReady] = useState(false);
  const openingSidebar = useReadingMode({
    reading,
    onReadingChange,
    sidebar: () => {
      const handle = reader.current?.handle;
      return handle === undefined
        ? undefined
        : {
            savedOpen: () => readerLayout.current().sidebarOpen,
            setOpen: (open) => {
              handle.setSidebarOpen(open);
            },
          };
    },
    keysActive: !hidden && pdf !== null,
    platform,
    onShortcut: toggleReading,
  });
  const jump = useReaderJump(readerJumps, (wanted) => {
    if (pdf === null || !ready || reader.current === null || !jumpFits(wanted, pdf.paper.paperId)) {
      return false;
    }
    reader.current.jumpTo(wanted.annotationId, wanted.page);
    return true;
  });

  const report = (reason: unknown) => {
    setError(reason instanceof Error ? reason.message : String(reason));
  };

  const showPdf = (opened: OpenedPdf) => {
    reader.current = null;
    setReady(false);
    setAnnotations(opened.paper.annotations.map(toStored));
    setNeedsRelocation(new Set());
    setNotFound(new Set());
    setUnsupported([]);
    setError(null);
    setNotice(null);
    setPage(null);
    setViewMode(null);
    setPdf(opened);
    onOpened(opened.name, opened.paper.paperId);
  };

  const startOpening = (open: (isLatest: () => boolean) => Promise<void>) => {
    latestOpening.current += 1;
    const opening = latestOpening.current;
    const isLatest = () => latestOpening.current === opening;
    open(isLatest).catch((reason: unknown) => {
      if (isLatest()) {
        report(reason);
      }
    });
  };

  const choosePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }
    const openedAt = event.timeStamp;
    startOpening(async (isLatest) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const paper = await window.kowhai.reader.openPaper({ sha256: await sha256Hex(bytes), fileName: file.name, content: bytes });
      if (isLatest()) {
        showPdf({ name: file.name, bytes, openedAt, paper });
      }
    });
  };

  const openStored = (paperId: string) => {
    const openedAt = performance.now();
    startOpening(async (isLatest) => {
      const result = await window.kowhai.reader.openStoredPaper(paperId);
      if (!isLatest()) {
        return;
      }
      if (result.kind === "opened") {
        showPdf({ name: result.fileName, bytes: result.content, openedAt, paper: result.paper });
      } else {
        setError(null);
        setNotice(storedPaperNotice(result));
      }
    });
  };

  usePaperRequests(readerOpens, readerJumps, pdf?.paper.paperId, openStored);

  const authorNameOf = (authorId: string): string => {
    if (pdf === null || authorId === pdf.paper.viewerId) {
      return authorName;
    }
    return pdf.paper.members.find((member) => member.id === authorId)?.name ?? authorName;
  };

  const startReader = (event: SyntheticEvent<HTMLIFrameElement>) => {
    if (pdf === null) {
      return;
    }
    const pending = readerJumps.pending();
    const start = jumpFits(pending, pdf.paper.paperId) ? pending : undefined;
    const paperId = pdf.paper.paperId;
    const remembered = readerViews.recall(paperId);
    const { sidebarOpen: savedSidebarOpen, sidebarWidth, sidebarView } = readerLayout.current();
    const sidebarOpen = openingSidebar(savedSidebarOpen);
    try {
      reader.current = openAnnotatedReader(event.currentTarget, {
        pdf: pdf.bytes,
        authorName,
        authorNameOf,
        stored: pdf.paper.annotations.map(toStored),
        store: storeFor(window.kowhai.reader, pdf.paper.paperId),
        ...(start === undefined ? {} : { startAt: start.annotationId === undefined ? { page: start.page } : { storedId: start.annotationId, page: start.page } }),
        ...(remembered === undefined ? {} : { viewState: remembered }),
        css: scrollbarCss(platform),
        sidebar: { sidebarOpen, sidebarWidth, sidebarView },
        onSidebarChange: readerLayout.update,
        shortcuts: { platform, onShortcut: toggleReading },
        onReady: () => {
          setReady(true);
        },
        onPageChange: setPage,
        onViewStateChange: (view) => {
          readerViews.remember(paperId, view);
        },
        onViewModeChange: setViewMode,
        onChange: setAnnotations,
        onNeedsRelocation: setNeedsRelocation,
        onUnsupported: (found) => {
          setUnsupported((current) => [...current, ...found]);
        },
        onError: report,
      });
      if (start !== undefined) {
        readerJumps.settle(start);
      }
    } catch (reason) {
      report(reason);
    }
  };

  const recolor = (id: string, color: string) => {
    reader.current?.edit(id, { color }).catch(report);
  };

  const comment = (id: string, text: string) => {
    reader.current?.edit(id, { comment: text }).catch(report);
  };

  const show = (id: string) => {
    reader.current?.show(id);
  };

  const relocate = (id: string) => {
    const current = reader.current;
    if (current === null) {
      return;
    }
    current
      .relocate(id)
      .then((moved) => {
        if (moved === undefined) {
          setNotFound((known) => new Set([...known, id]));
          return;
        }
        setNeedsRelocation((known) => new Set([...known].filter((each) => each !== id)));
        current.show(moved.id);
      })
      .catch(report);
  };

  const remove = (id: string) => {
    reader.current?.remove(id).catch(report);
  };

  const togglePanel = () => {
    if (narrow) {
      setNarrowChoice((choice) => toggledNarrowChoice(choice, "panel"));
      return;
    }
    setPanelOpen(readerLayout.update({ panelOpen: !panelOpen }).panelOpen);
  };

  function toggleReading() {
    setReadingMode(readerLayout.update({ readingMode: !readerLayout.current().readingMode }).readingMode);
  }

  const list = inReadingOrder(annotations);

  return (
    <section className="screen reader-screen" hidden={hidden} aria-label="閱讀器" data-testid="reader-screen">
      <div className="reader-bar">
        <input
          id={pickerId}
          className="visually-hidden"
          data-testid="open-pdf"
          type="file"
          accept="application/pdf,.pdf"
          onChange={choosePdf}
        />
        <PdfPicker label={pdf === null ? "開啟 PDF" : "開啟其他 PDF"} primary={false} />
        {pdf === null ? (
          <span className="reader-bar-hint">還沒有開啟論文</span>
        ) : (
          <span className="reader-bar-name" data-testid="open-pdf-name">
            {pdf.name}
          </span>
        )}
        {pdf === null || page === null ? null : (
          <span className="reader-bar-page" data-testid="reader-page" data-page={String(page + 1)}>
            {pageLabel(page)}
          </span>
        )}
        {notice === null ? null : (
          <span className="reader-notice" data-testid="reader-notice" role="status">
            {notice}
          </span>
        )}
        {error === null ? null : (
          <span className="reader-error" data-testid="reader-error" role="alert">
            {error}
          </span>
        )}
        {pdf === null ? null : (
          <ViewControls
            mode={viewMode}
            onSpread={(mode) => reader.current?.handle.setSpreadMode(mode)}
            onMore={() => reader.current?.handle.openViewOptions()}
          />
        )}
        {pdf === null ? null : (
          <div className="reader-bar-frame" role="group" aria-label="版面">
            <IconButton
              icon="readingMode"
              label="閱讀模式"
              hint={readingShortcut}
              data-testid="reader-reading-mode"
              aria-pressed={reading}
              aria-keyshortcuts={platform === "darwin" ? "Meta+Shift+F" : "Control+Shift+F"}
              onClick={toggleReading}
            />
            <IconButton
              icon="panelRight"
              label={frame.panelShown ? "收起標註欄" : `顯示標註欄（${String(list.length)} 個標註）`}
              {...(frame.panelShown || list.length === 0 ? {} : { badge: list.length > 99 ? "99+" : String(list.length) })}
              data-testid="reader-panel-toggle"
              aria-pressed={frame.panelShown}
              aria-controls="reader-annotation-panel"
              onClick={togglePanel}
            />
          </div>
        )}
      </div>
      {jump === null || jumpFits(jump, pdf?.paper.paperId) ? null : <JumpBar jump={jump} otherPaperOpen={pdf !== null} />}
      {pdf === null ? (
        <div className="reader-empty">
          <EmptyState title="選一個 PDF 開始讀" testId="reader-empty" actions={<PdfPicker label="選擇 PDF" primary />}>
            PDF 會在 zotero/reader 裡打開。你畫的螢光標記和底線會列在右邊。
          </EmptyState>
          <ReaderShelf papers={papersToReopen} onOpen={openStored} />
        </div>
      ) : (
        <div className="reader-body" data-testid="reader-body" data-narrow={String(narrow)}>
          {hidden && !ready ? null : (
            <iframe
              key={`${pdf.name}-${pdf.openedAt}`}
              data-testid="reader-frame"
              title="PDF 閱讀器"
              src={zoteroReaderPage}
              onLoad={startReader}
            />
          )}
          <aside className="panel" id="reader-annotation-panel" aria-label="標註" data-testid="reader-panel" data-floats={String(frame.panelFloats)} hidden={!frame.panelShown}>
            <PanelHandle panel="reader-annotations" />
            <div className="panel-head">
              <span className="text-label">標註 · {list.length}</span>
            </div>
            <div className="panel-body">
              {unsupported.length === 0 ? null : (
                <p className="panel-note" data-testid="annotation-unsupported" role="status">
                  {unsupported.length} 個標註讀不到位置，無法保存，已從論文上移除。
                </p>
              )}
              <AnnotationList annotations={list} needsRelocation={needsRelocation} notFound={notFound} authorNameOf={authorNameOf} onRecolor={recolor} onComment={comment} onShow={show} onRelocate={relocate} onRemove={remove} />
            </div>
            <ReaderClaims paperId={pdf.paper.paperId} reader={reader} ready={ready} onError={report} />
          </aside>
        </div>
      )}
    </section>
  );
}
