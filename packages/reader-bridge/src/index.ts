export { anchorQuote, findQuote, layoutText, pagesNearest, rectsForSpan, type Anchor, type LaidOutText, type PageLayout } from "./anchor";
export {
  clampSidebarWidth,
  defaultReaderLayout,
  parseReaderLayout,
  sidebarCallbacks,
  sidebarViews,
  sidebarWidthRange,
  type ReaderLayout,
  type SidebarCallbacks,
  type SidebarLayout,
  type SidebarView,
} from "./layout";
export { parseAnnotationIds, parseReaderAnnotations, readerAnnotationTypes, type ReaderAnnotation } from "./annotation";
export {
  changeBetween,
  keptKinds,
  movedOnPage,
  normalizeColor,
  readerToDraft,
  sortIndexFor,
  storedToReader,
  type AnnotationChange,
  type AnnotationDraft,
  type DraftResult,
  type KeptKind,
  type PlacedAnnotation,
  type ReaderAnnotationInput,
  type Rect,
  type StoredAnnotation,
} from "./convert";
export {
  openAnnotatedReader,
  openReader,
  zoteroReaderPage,
  type AnnotatedReader,
  type OpenAnnotatedReaderRequest,
  type OpenReaderRequest,
  type ReaderHandle,
} from "./open-reader";
export { collapseWhitespace, quoteContextLength, quoteFor, quoteMatches, type TextQuote } from "./quote";
export { annotationsNeedingRelocation } from "./relocate";
export type { ReaderLocation } from "./boundaries/reader-window";
export { locationFor, pageIndexFromViewState, parseRememberedViews, parseViewState, viewStateHandler, type SavedViewState, type ViewStateListeners } from "./view-state";
export { createAnnotationSession, type AnnotationSession, type AnnotationSessionOptions, type AnnotationStore, type UnsupportedAnnotation } from "./session";
export {
  scrollModeFrom,
  scrollModes,
  spreadAllowed,
  spreadModeFrom,
  spreadModes,
  viewMenu,
  viewModeFromViewState,
  type ContextMenuGroups,
  type ContextMenuItem,
  type ReaderViewControls,
  type ReaderViewState,
  type ScrollMode,
  type SplitType,
  type SpreadMode,
  type ViewMode,
} from "./view-menu";
