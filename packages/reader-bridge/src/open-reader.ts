import { parseAnnotationIds, parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import { anchorQuote, type PageLayout } from "./anchor";
import { readPageCount, readPageLayout, readPageText } from "./boundaries/page-text";
import { readerViewControls, setSidebarOpen, settleViewerLocation, watchReaderKeys, watchViewContextMenus, whenInitialized } from "./boundaries/reader-view";
import { styleReader } from "./boundaries/reader-style";
import { readerCss } from "./reader-css";
import { isHistoryShortcut, isTypingTarget, readerShortcut, type ReaderShortcut } from "./shortcuts";
import { zoteroReaderWindow, type ReaderLocation } from "./boundaries/reader-window";
import { storedToReader, type AnnotationChange, type StoredAnnotation } from "./convert";
import { annotationsNeedingRelocation } from "./relocate";
import { createClaimMarks, isClaimReaderId, type ClaimMark } from "./claim-marks";
import { defaultReaderLayout, sidebarCallbacks, type SidebarLayout } from "./layout";
import { locationFor, viewStateHandler, type SavedViewState } from "./view-state";
import type { ReaderSelection } from "./selection";
import { viewModeFromViewState, type SpreadMode, type ViewMode } from "./view-menu";
import { createAnnotationSession, type AnnotationSession, type AnnotationStore, type UnsupportedAnnotation } from "./session";

export const zoteroReaderPage = "./zotero-reader/reader.html";

export interface OpenReaderRequest {
  readonly pdf: Uint8Array;
  readonly authorName: string;
  readonly annotations: readonly unknown[];
  readonly location?: ReaderLocation;
  readonly viewState?: SavedViewState;
  readonly sidebar?: SidebarLayout;
  readonly onReady?: () => void;
  readonly css?: string;
  readonly onPageChange?: (page: number) => void;
  readonly onViewStateChange?: (state: SavedViewState) => void;
  readonly onViewModeChange?: (mode: ViewMode) => void;
  readonly onSidebarChange?: (change: Partial<SidebarLayout>) => void;
  readonly shortcuts?: ReaderShortcuts;
  readonly onAskAboutSelection?: (selection: ReaderSelection) => void;
  readonly onAnnotationsSaved: (annotations: readonly ReaderAnnotation[]) => void;
  readonly onAnnotationsDeleted: (ids: readonly string[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface ReaderShortcuts {
  readonly platform: string;
  readonly onShortcut: (shortcut: ReaderShortcut) => void;
}

export interface ReaderHandle {
  readonly setAnnotations: (annotations: readonly unknown[]) => void;
  readonly unsetAnnotations: (ids: readonly string[]) => void;
  readonly pageText: (page: number) => Promise<string | undefined>;
  readonly pageCount: () => Promise<number | undefined>;
  readonly pageLayout: (page: number) => Promise<PageLayout | undefined>;
  readonly navigate: (location: ReaderLocation) => void;
  readonly show: (readerId: string) => void;
  readonly setSpreadMode: (mode: SpreadMode) => void;
  readonly openViewOptions: () => void;
  readonly setSidebarOpen: (open: boolean) => void;
}

const ignore = (): void => undefined;

const settledFrames = 2;

function whenShown(frame: HTMLIFrameElement): Promise<void> {
  const view = frame.ownerDocument.defaultView;
  if (view === null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const state = { settled: 0 };
    const step = () => {
      const shown = frame.isConnected && frame.clientWidth > 0 && frame.clientHeight > 0;
      state.settled = shown ? state.settled + 1 : 0;
      if (state.settled > settledFrames) {
        resolve();
        return;
      }
      view.requestAnimationFrame(step);
    };
    view.requestAnimationFrame(step);
  });
}

const unusedCallbacks = [
  "onAddToNote",
  "onDeletePages",
  "onOpenLink",
  "onOpenReadAloudFirstRunPopup",
  "onReadAloudEngineStateChanged",
  "onRotatePages",
  "onSaveCustomThemes",
  "onSetDarkTheme",
  "onSetDataTransferAnnotations",
  "onSetLightTheme",
  "onSetReadAloudVoice",
  "onSetZoom",
  "onTextSelectionAnnotationModeChange",
] as const;

function guard<T>(parse: (value: unknown) => T, deliver: (parsed: T) => void, onError: (error: unknown) => void) {
  return (value: unknown): void => {
    try {
      deliver(parse(value));
    } catch (error) {
      onError(error);
    }
  };
}

export function openReader(frame: HTMLIFrameElement, request: OpenReaderRequest): ReaderHandle {
  const target = zoteroReaderWindow(frame);
  const sidebar = request.sidebar ?? defaultReaderLayout;
  const handleViewState = viewStateHandler(request);
  const reader = target.createReader({
    ...Object.fromEntries(unusedCallbacks.map((name) => [name, ignore])),
    type: "pdf",
    data: { buf: request.pdf, url: frame.ownerDocument.location.href },
    ...(request.location === undefined ? {} : { location: request.location }),
    ...(request.viewState === undefined ? {} : { primaryViewState: request.viewState }),
    annotations: request.annotations,
    readOnly: false,
    authorName: request.authorName,
    showAnnotations: true,
    sidebarOpen: sidebar.sidebarOpen,
    sidebarWidth: sidebar.sidebarWidth,
    sidebarView: sidebar.sidebarView,
    ...sidebarCallbacks(request.onSidebarChange ?? ignore),
    onSaveAnnotations: guard(parseReaderAnnotations, request.onAnnotationsSaved, request.onError),
    onDeleteAnnotations: guard(parseAnnotationIds, request.onAnnotationsDeleted, request.onError),
    onChangeViewState: (state: unknown, primary: unknown) => {
      handleViewState(state, primary);
      if (primary === false) {
        return;
      }
      const mode = viewModeFromViewState(state);
      if (mode !== undefined) {
        request.onViewModeChange?.(mode);
      }
    },
    onConfirm: (title: string, text: string) => frame.ownerDocument.defaultView?.confirm(`${title}\n\n${text}`) ?? false,
  });
  whenInitialized(reader)
    .then(() => {
      if (frame.isConnected) {
        request.onReady?.();
      }
    })
    .catch(request.onError);
  const controls = readerViewControls(reader);
  styleReader(frame, readerCss, request.css ?? "");
  watchViewContextMenus(frame, reader, request.onError, request.onAskAboutSelection);
  const shortcuts = request.shortcuts;
  if (shortcuts !== undefined) {
    watchReaderKeys(frame, (event) => {
      const shortcut = readerShortcut(event, shortcuts.platform);
      if (shortcut !== undefined && !(isHistoryShortcut(shortcut) && isTypingTarget(event.target))) {
        event.preventDefault();
        event.stopPropagation();
        shortcuts.onShortcut(shortcut);
      }
    });
  }
  const texts = new Map<number, Promise<string | undefined>>();
  return {
    setAnnotations: (annotations) => {
      reader.setAnnotations(annotations);
    },
    unsetAnnotations: (ids) => {
      reader.unsetAnnotations(ids);
    },
    navigate: (location) => {
      whenShown(frame)
        .then(() => reader.navigate(location))
        .then(() => {
          settleViewerLocation(reader);
        })
        .catch(request.onError);
    },
    pageText: (page) => {
      const known = texts.get(page);
      if (known !== undefined) {
        return known;
      }
      const reading = readPageText(frame, page).catch(() => undefined);
      texts.set(page, reading);
      return reading;
    },
    pageCount: () => readPageCount(frame).catch(() => undefined),
    pageLayout: (page) => readPageLayout(frame, page).catch(() => undefined),
    show: (readerId) => {
      reader.navigate({ annotationID: readerId });
      reader.setSelectedAnnotations([readerId]);
      settleViewerLocation(reader);
    },
    setSpreadMode: (mode) => {
      try {
        controls.setSpreadMode(mode);
        const state = controls.state();
        if (state !== undefined) {
          request.onViewModeChange?.({ spread: mode, scroll: state.scroll });
        }
      } catch (error) {
        request.onError(error);
      }
    },
    openViewOptions: () => {
      try {
        controls.openViewOptions();
      } catch (error) {
        request.onError(error);
      }
    },
    setSidebarOpen: (open) => {
      try {
        setSidebarOpen(reader, open);
      } catch (error) {
        request.onError(error);
      }
    },
  };
}

export interface OpenAnnotatedReaderRequest {
  readonly pdf: Uint8Array;
  readonly authorName: string;
  readonly authorNameOf: (authorId: string) => string;
  readonly stored: readonly StoredAnnotation[];
  readonly store: AnnotationStore;
  readonly css?: string;
  readonly startAt?: { readonly storedId?: string; readonly page: number };
  readonly viewState?: SavedViewState;
  readonly sidebar?: SidebarLayout;
  readonly onReady?: () => void;
  readonly onPageChange?: (page: number) => void;
  readonly onViewStateChange?: (state: SavedViewState) => void;
  readonly onViewModeChange?: (mode: ViewMode) => void;
  readonly onSidebarChange?: (change: Partial<SidebarLayout>) => void;
  readonly shortcuts?: ReaderShortcuts;
  readonly onAskAboutSelection?: (selection: ReaderSelection) => void;
  readonly onChange: (annotations: readonly StoredAnnotation[]) => void;
  readonly onNeedsRelocation: (ids: ReadonlySet<string>) => void;
  readonly onUnsupported: (annotations: readonly UnsupportedAnnotation[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface AnnotatedReader {
  readonly session: AnnotationSession;
  readonly handle: ReaderHandle;
  readonly edit: (storedId: string, change: AnnotationChange) => Promise<StoredAnnotation | undefined>;
  readonly remove: (storedId: string) => Promise<void>;
  readonly relocate: (storedId: string) => Promise<StoredAnnotation | undefined>;
  readonly jumpTo: (storedId: string | undefined, page: number) => void;
  readonly show: (storedId: string) => boolean;
  readonly showClaims: (claims: readonly ClaimMark[]) => Promise<ReadonlySet<string> | undefined>;
  readonly showClaim: (claimId: string) => boolean;
}

function startLocation(stored: readonly StoredAnnotation[], start: { readonly storedId?: string; readonly page: number }): ReaderLocation {
  return locationFor(stored.some((annotation) => annotation.id === start.storedId) ? start.storedId : undefined, start.page);
}

export function openAnnotatedReader(frame: HTMLIFrameElement, request: OpenAnnotatedReaderRequest): AnnotatedReader {
  return connectAnnotatedReader((readerRequest) => openReader(frame, readerRequest), request);
}

export function connectAnnotatedReader(open: (request: OpenReaderRequest) => ReaderHandle, request: OpenAnnotatedReaderRequest): AnnotatedReader {
  const pending: { session: AnnotationSession | undefined } = { session: undefined };
  const handle = open({
    pdf: request.pdf,
    authorName: request.authorName,
    annotations: request.stored.map((annotation) => storedToReader(annotation, request.authorNameOf(annotation.authorId))),
    ...(request.startAt === undefined ? {} : { location: startLocation(request.stored, request.startAt) }),
    ...(request.viewState === undefined ? {} : { viewState: request.viewState }),
    ...(request.onReady === undefined ? {} : { onReady: request.onReady }),
    ...(request.onPageChange === undefined ? {} : { onPageChange: request.onPageChange }),
    ...(request.onViewStateChange === undefined ? {} : { onViewStateChange: request.onViewStateChange }),
    ...(request.onViewModeChange === undefined ? {} : { onViewModeChange: request.onViewModeChange }),
    ...(request.css === undefined ? {} : { css: request.css }),
    ...(request.sidebar === undefined ? {} : { sidebar: request.sidebar }),
    ...(request.onSidebarChange === undefined ? {} : { onSidebarChange: request.onSidebarChange }),
    ...(request.shortcuts === undefined ? {} : { shortcuts: request.shortcuts }),
    ...(request.onAskAboutSelection === undefined ? {} : { onAskAboutSelection: request.onAskAboutSelection }),
    onAnnotationsSaved: (annotations) => {
      void pending.session?.saved(annotations.filter((annotation) => !isClaimReaderId(annotation.id)));
    },
    onAnnotationsDeleted: (ids) => {
      void pending.session?.deleted(ids);
    },
    onError: request.onError,
  });
  const claims = createClaimMarks(handle);
  const session = createAnnotationSession({
    store: request.store,
    stored: request.stored,
    pageText: handle.pageText,
    onChange: request.onChange,
    onUnsupported: (annotations) => {
      handle.unsetAnnotations(annotations.map((annotation) => annotation.readerId));
      request.onUnsupported(annotations);
    },
    onError: request.onError,
  });
  pending.session = session;
  annotationsNeedingRelocation(request.stored, handle.pageText).then(request.onNeedsRelocation, request.onError);
  return {
    session,
    handle,
    edit: async (storedId, change) => {
      const readerId = session.readerIdFor(storedId);
      const updated = await session.edit(storedId, change);
      if (updated !== undefined && readerId !== undefined) {
        handle.setAnnotations([{ ...storedToReader(updated, request.authorNameOf(updated.authorId)), id: readerId }]);
      }
      return updated;
    },
    remove: async (storedId) => {
      const readerId = session.readerIdFor(storedId);
      await session.discard(storedId);
      if (readerId !== undefined) {
        handle.unsetAnnotations([readerId]);
      }
    },
    relocate: async (storedId) => {
      const lost = session.annotations().find((annotation) => annotation.id === storedId);
      const quote = lost?.quote;
      if (lost === undefined || quote === undefined) {
        return undefined;
      }
      const pageCount = await handle.pageCount();
      if (pageCount === undefined) {
        return undefined;
      }
      const anchor = await anchorQuote(quote, lost.page, pageCount, handle.pageLayout);
      if (anchor === undefined) {
        return undefined;
      }
      const readerId = session.readerIdFor(storedId);
      const moved = await session.move(storedId, { page: anchor.page, rects: [...anchor.rects], quote: anchor.quote });
      if (moved !== undefined && readerId !== undefined) {
        handle.setAnnotations([{ ...storedToReader(moved, request.authorNameOf(moved.authorId)), id: readerId }]);
      }
      return moved;
    },
    jumpTo: (storedId, page) => {
      handle.navigate(locationFor(storedId === undefined ? undefined : session.readerIdFor(storedId), page));
    },
    show: (storedId) => {
      const readerId = session.readerIdFor(storedId);
      if (readerId === undefined) {
        return false;
      }
      handle.show(readerId);
      return true;
    },
    showClaims: async (marks) => {
      try {
        return await claims.show(marks);
      } catch (error) {
        request.onError(error);
        return undefined;
      }
    },
    showClaim: (claimId) => {
      const readerId = claims.readerIdFor(claimId);
      if (readerId === undefined) {
        return false;
      }
      handle.show(readerId);
      return true;
    },
  };
}
