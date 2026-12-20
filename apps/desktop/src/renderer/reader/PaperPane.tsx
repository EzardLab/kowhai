import {
  openAnnotatedReader,
  readingModeShortcutLabel,
  isHistoryShortcut,
  isTabShortcut,
  spreadAllowed,
  spreadModes,
  zoteroReaderPage,
  type AnnotatedReader,
  type SpreadMode,
  type StoredAnnotation,
  type TabShortcut,
  type UnsupportedAnnotation,
  type ViewMode,
} from "@kowhai/reader-bridge";
import type { Editor, JSONContent } from "@tiptap/core";
import { useRef, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { agentAsks } from "../agent-panel/ask-prompt";
import { scrollbarCss } from "../design/scrollbar";
import { useReaderJump } from "../hooks/use-reader-jump";
import { useAutoReading } from "../hooks/use-reading-status";
import { useReadingSidebar } from "../hooks/use-reading-mode";
import { addQuote } from "../notes/add-quote";
import { annotationQuoteContent, claimQuoteContent } from "../notes/notes-model";
import { PaperNote } from "../notes/PaperNote";
import { searchPalette } from "../search/search-palette";
import { PanelHandle } from "../shell/PanelHandle";
import { runHistory } from "../shell/undo-toast";
import { IconButton, type IconName } from "../ui";
import { AnnotationList } from "./AnnotationList";
import { layoutMemoryIn } from "./layout-memory";
import { PanelTabs, type PanelView } from "./PanelTabs";
import type { ShownClaim } from "./reader-claims";
import type { ReaderFrame } from "./reader-frame";
import { jumpFits, pageLabel, readerJumps } from "./reader-jump";
import { ReaderClaims } from "./ReaderClaims";
import { PaperSummaryCard } from "../summary/PaperSummaryCard";
import { inReadingOrder, storeFor, toStored } from "./reader-store";
import type { LoadedPdf } from "./reader-tabs";
import { viewMemoryIn } from "./view-memory";

const readerViews = viewMemoryIn(window.localStorage);
export const readerLayout = layoutMemoryIn(window.localStorage);
const platform = window.kowhai.platform;
const readingShortcut = readingModeShortcutLabel(platform);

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

function panelId(paperId: string): string {
  return `reader-annotation-panel-${paperId}`;
}

export interface PaperPaneProps {
  readonly pdf: LoadedPdf;
  readonly active: boolean;
  readonly screenHidden: boolean;
  readonly authorName: string;
  readonly narrow: boolean;
  readonly frame: ReaderFrame;
  readonly toolSlot: HTMLElement | null;
  readonly panelView: PanelView;
  readonly onPanelView: (view: PanelView) => void;
  readonly onTogglePanel: () => void;
  readonly onToggleReading: () => void;
  readonly onTabShortcut: (shortcut: TabShortcut) => void;
}

export function PaperPane({ pdf, active, screenHidden, authorName, narrow, frame, toolSlot, panelView, onPanelView, onTogglePanel, onToggleReading, onTabShortcut }: PaperPaneProps) {
  const { paperId } = pdf.paper;
  const [annotations, setAnnotations] = useState<readonly StoredAnnotation[]>(() => pdf.paper.annotations.map(toStored));
  const [needsRelocation, setNeedsRelocation] = useState<ReadonlySet<string>>(new Set());
  const [notFound, setNotFound] = useState<ReadonlySet<string>>(new Set());
  const [unsupported, setUnsupported] = useState<readonly UnsupportedAnnotation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode | null>(null);
  const [ready, setReady] = useState(false);
  const [noteEditor, setNoteEditor] = useState<Editor | null>(null);
  const reader = useRef<AnnotatedReader | null>(null);
  useAutoReading(paperId, ready, page, reader);
  const openingSidebar = useReadingSidebar(frame.reading, () => {
    const handle = reader.current?.handle;
    return handle === undefined
      ? undefined
      : {
          savedOpen: () => readerLayout.current().sidebarOpen,
          setOpen: (open) => {
            handle.setSidebarOpen(open);
          },
        };
  });
  useReaderJump(readerJumps, (wanted) => {
    if (!active || !ready || reader.current === null || !jumpFits(wanted, paperId)) {
      return false;
    }
    reader.current.jumpTo(wanted.annotationId, wanted.page);
    return true;
  });

  const report = (reason: unknown) => {
    setError(reason instanceof Error ? reason.message : String(reason));
  };

  const authorNameOf = (authorId: string): string => {
    if (authorId === pdf.paper.viewerId) {
      return authorName;
    }
    return pdf.paper.members.find((member) => member.id === authorId)?.name ?? authorName;
  };

  const askAgent = (page: number, quote: string) => {
    agentAsks.request({ paperId, title: pdf.paper.title, page, quote });
  };

  const startReader = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const pending = readerJumps.pending();
    const start = jumpFits(pending, paperId) ? pending : undefined;
    const remembered = readerViews.recall(paperId);
    const { sidebarOpen: savedSidebarOpen, sidebarWidth, sidebarView } = readerLayout.current();
    const sidebarOpen = openingSidebar(savedSidebarOpen);
    try {
      reader.current = openAnnotatedReader(event.currentTarget, {
        pdf: pdf.bytes.slice(),
        authorName,
        authorNameOf,
        stored: pdf.paper.annotations.map(toStored),
        store: storeFor(window.kowhai.reader, paperId),
        ...(start === undefined ? {} : { startAt: start.annotationId === undefined ? { page: start.page } : { storedId: start.annotationId, page: start.page } }),
        ...(remembered === undefined ? {} : { viewState: remembered }),
        css: scrollbarCss(platform),
        sidebar: { sidebarOpen, sidebarWidth, sidebarView },
        onSidebarChange: readerLayout.update,
        shortcuts: {
          platform,
          onShortcut: (shortcut) => {
            if (isTabShortcut(shortcut)) {
              onTabShortcut(shortcut);
            } else if (shortcut === "search") {
              searchPalette.toggle();
            } else if (isHistoryShortcut(shortcut)) {
              runHistory(shortcut);
            } else {
              onToggleReading();
            }
          },
        },
        onAskAboutSelection: (selection) => {
          askAgent(selection.page, selection.text);
        },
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

  const quoteInto = (note: Editor, quote: JSONContent) => {
    if (!note.isDestroyed) {
      onPanelView("note");
      addQuote(note, quote);
    }
  };

  const quoteAnnotation =
    noteEditor === null
      ? null
      : (annotation: StoredAnnotation) => {
          quoteInto(noteEditor, annotationQuoteContent(annotation));
        };

  const quoteClaim =
    noteEditor === null
      ? null
      : (claim: ShownClaim) => {
          quoteInto(noteEditor, claimQuoteContent(claim));
        };

  const list = inReadingOrder(annotations);
  const tools = (
    <>
      {page === null ? null : (
        <span className="visually-hidden" data-testid="reader-page" data-page={String(page + 1)}>
          {pageLabel(page)}
        </span>
      )}
      <ViewControls
        mode={viewMode}
        onSpread={(mode) => reader.current?.handle.setSpreadMode(mode)}
        onMore={() => reader.current?.handle.openViewOptions()}
      />
      <div className="reader-bar-frame" role="group" aria-label="版面">
        <IconButton
          icon="readingMode"
          label="閱讀模式"
          hint={readingShortcut}
          data-testid="reader-reading-mode"
          aria-pressed={frame.reading}
          aria-keyshortcuts={platform === "darwin" ? "Meta+Shift+F" : "Control+Shift+F"}
          onClick={onToggleReading}
        />
        <IconButton
          icon="panelRight"
          label={frame.panelShown ? "收起標註欄" : `顯示標註欄（${String(list.length)} 個標註）`}
          {...(frame.panelShown || list.length === 0 ? {} : { badge: list.length > 99 ? "99+" : String(list.length) })}
          data-testid="reader-panel-toggle"
          aria-pressed={frame.panelShown}
          aria-controls={panelId(paperId)}
          onClick={onTogglePanel}
        />
      </div>
    </>
  );

  return (
    <div className="reader-pane" data-testid={active ? "reader-pane" : "reader-pane-idle"} data-active={String(active)} data-paper={paperId}>
      {active && toolSlot !== null ? createPortal(tools, toolSlot) : null}
      {error === null ? null : (
        <div className="reader-messages">
          <span className="reader-error" data-testid="reader-error" role="alert">
            {error}
          </span>
        </div>
      )}
      <div className="reader-body" data-testid={active ? "reader-body" : "reader-body-idle"} data-narrow={String(narrow)}>
        {(screenHidden || !active) && !ready ? null : (
          <iframe data-testid={active ? "reader-frame" : "reader-frame-idle"} title="PDF 閱讀器" src={zoteroReaderPage} onLoad={startReader} />
        )}
        <aside className="panel" id={panelId(paperId)} aria-label="標註和筆記" data-testid={active ? "reader-panel" : "reader-panel-idle"} data-floats={String(frame.panelFloats)} hidden={!frame.panelShown}>
          <PanelHandle panel="reader-annotations" />
          <PanelTabs view={panelView} onView={onPanelView} />
          <div className="reader-marks" hidden={panelView !== "marks"}>
            <div className="reader-summary">
              <PaperSummaryCard paperId={paperId} hasPdf testId={active ? "reader-summary" : "reader-summary-idle"} />
            </div>
            <div className="panel-head">
              <span className="text-label">標註 · {list.length}</span>
            </div>
            <div className="panel-body">
              {unsupported.length === 0 ? null : (
                <p className="panel-note" data-testid="annotation-unsupported" role="status">
                  {unsupported.length} 個標註讀不到位置，無法保存，已從論文上移除。
                </p>
              )}
              <AnnotationList
                annotations={list}
                needsRelocation={needsRelocation}
                notFound={notFound}
                authorNameOf={authorNameOf}
                onRecolor={recolor}
                onComment={comment}
                onShow={show}
                onQuote={quoteAnnotation}
                onAsk={(annotation) => {
                  askAgent(annotation.page, annotation.quote?.exact ?? "");
                }}
                onRelocate={relocate}
                onRemove={remove}
              />
            </div>
            <ReaderClaims paperId={paperId} reader={reader} ready={ready} onError={report} onQuote={quoteClaim} />
          </div>
          <section className="reader-note" aria-label="這篇論文的筆記" data-testid={active ? "reader-note" : "reader-note-idle"} hidden={panelView !== "note"}>
            <PaperNote paperId={paperId} hint="邊讀邊寫。在「標註與論點」裡按引用圖示（❞），那段文字就會放進這份筆記。" onEditor={setNoteEditor} />
          </section>
        </aside>
      </div>
    </div>
  );
}
