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
  defaultFontSize,
  inkBounds,
  keptKinds,
  movedOnPage,
  normalizeColor,
  positionOf,
  readerToDraft,
  sortIndexFor,
  storedToReader,
  type AnnotationChange,
  type AnnotationDraft,
  type DraftResult,
  type KeptKind,
  type Ink,
  type PlacedAnnotation,
  type ReaderPosition,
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
  type ReaderShortcuts,
} from "./open-reader";
export type { ClaimMark } from "./claim-marks";
export {
  closeTabShortcutLabel,
  isHistoryShortcut,
  isTabShortcut,
  isTypingTarget,
  readerShortcut,
  readingModeShortcutLabel,
  redoShortcutLabels,
  searchShortcutLabel,
  undoShortcutLabels,
  type HistoryShortcut,
  type ReaderShortcut,
  type ShortcutKey,
  type TabShortcut,
} from "./shortcuts";
export { collapseWhitespace, quoteContextLength, quoteFor, quoteMatches, type TextQuote } from "./quote";
export { annotationsNeedingRelocation } from "./relocate";
export { askAboutSelectionLabel, selectionFromRanges, withAskItem, type ReaderSelection } from "./selection";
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
