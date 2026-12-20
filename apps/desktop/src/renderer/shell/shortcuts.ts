import {
  closeTabShortcutLabel,
  readingModeShortcutLabel,
  redoShortcutLabels,
  searchShortcutLabel,
  undoShortcutLabels,
  type ReaderShortcut,
  type ShortcutKey,
} from "@kowhai/reader-bridge";
import type { LibraryKey } from "../library/library-keys";
import type { KeyPress, ReviewKey } from "../review/review-keys";

export type KeyPlatform = "mac" | "other";

export interface ShortcutRow {
  readonly id: string;
  readonly what: string;
  readonly keys: Readonly<Record<KeyPlatform, readonly string[]>>;
  readonly sources: readonly string[];
}

export interface ShortcutSection {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly ShortcutRow[];
}

export interface ReaderShortcutRow extends ShortcutRow {
  readonly presses: Readonly<Record<KeyPlatform, ShortcutKey>>;
}

export interface ReviewShortcutRow extends ShortcutRow {
  readonly press: KeyPress;
}

export interface LibraryShortcutRow extends ShortcutRow {
  readonly presses: readonly KeyPress[];
}

const renderer = (path: string): string => `apps/desktop/src/renderer/${path}`;
const readerBridge = (path: string): string => `packages/reader-bridge/src/${path}`;

const same = (...keys: readonly string[]): Readonly<Record<KeyPlatform, readonly string[]>> => ({ mac: keys, other: keys });

const press = (code: string, held: Partial<Pick<ShortcutKey, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">>): ShortcutKey => ({
  code,
  ctrlKey: held.ctrlKey ?? false,
  metaKey: held.metaKey ?? false,
  shiftKey: held.shiftKey ?? false,
  altKey: held.altKey ?? false,
});

const tabSources = [renderer("hooks/use-tab-keys.ts"), readerBridge("boundaries/reader-view.ts")];
const undoSources = [renderer("hooks/use-undo.ts"), readerBridge("boundaries/reader-view.ts")];

export const readerShortcutRows: Readonly<Record<ReaderShortcut, ReaderShortcutRow>> = {
  "next-tab": {
    id: "next-tab",
    what: "下一個分頁",
    keys: same("Ctrl+Tab"),
    presses: { mac: press("Tab", { ctrlKey: true }), other: press("Tab", { ctrlKey: true }) },
    sources: tabSources,
  },
  "previous-tab": {
    id: "previous-tab",
    what: "上一個分頁",
    keys: same("Ctrl+Shift+Tab"),
    presses: { mac: press("Tab", { ctrlKey: true, shiftKey: true }), other: press("Tab", { ctrlKey: true, shiftKey: true }) },
    sources: tabSources,
  },
  "close-tab": {
    id: "close-tab",
    what: "關閉這篇論文的分頁",
    keys: { mac: [closeTabShortcutLabel("darwin")], other: [closeTabShortcutLabel("win32")] },
    presses: { mac: press("KeyW", { metaKey: true }), other: press("KeyW", { ctrlKey: true }) },
    sources: tabSources,
  },
  "reading-mode": {
    id: "reading-mode",
    what: "開關閱讀模式（收起側欄，只留論文）",
    keys: { mac: [readingModeShortcutLabel("darwin")], other: [readingModeShortcutLabel("win32")] },
    presses: { mac: press("KeyF", { metaKey: true, shiftKey: true }), other: press("KeyF", { ctrlKey: true, shiftKey: true }) },
    sources: [renderer("hooks/use-reading-mode.ts"), readerBridge("boundaries/reader-view.ts")],
  },
  undo: {
    id: "undo",
    what: "復原上一步（在輸入欄位裡則復原打的字）",
    keys: { mac: undoShortcutLabels("darwin"), other: undoShortcutLabels("win32") },
    presses: { mac: press("KeyZ", { metaKey: true }), other: press("KeyZ", { ctrlKey: true }) },
    sources: undoSources,
  },
  redo: {
    id: "redo",
    what: "重做剛才復原的那一步",
    keys: { mac: redoShortcutLabels("darwin"), other: redoShortcutLabels("win32") },
    presses: { mac: press("KeyZ", { metaKey: true, shiftKey: true }), other: press("KeyZ", { ctrlKey: true, shiftKey: true }) },
    sources: undoSources,
  },
  search: {
    id: "search",
    what: "搜尋全部（論文、標註、筆記、論點、PDF 內文）",
    keys: { mac: [searchShortcutLabel("darwin")], other: [searchShortcutLabel("win32")] },
    presses: { mac: press("KeyK", { metaKey: true }), other: press("KeyK", { ctrlKey: true }) },
    sources: [renderer("hooks/use-search-palette.ts"), readerBridge("boundaries/reader-view.ts")],
  },
};

const reviewPress = (key: string): KeyPress => ({ key, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false });
const reviewSources = [renderer("hooks/use-review-keys.ts")];

export const reviewShortcutRows: Readonly<Record<ReviewKey, ReviewShortcutRow>> = {
  next: { id: "review-next", what: "下一筆", keys: same("↓"), press: reviewPress("ArrowDown"), sources: reviewSources },
  previous: { id: "review-previous", what: "上一筆", keys: same("↑"), press: reviewPress("ArrowUp"), sources: reviewSources },
  confirm: { id: "review-confirm", what: "確認這筆", keys: same("Enter"), press: reviewPress("Enter"), sources: reviewSources },
  edit: { id: "review-edit", what: "修改這筆", keys: same("E"), press: reviewPress("e"), sources: reviewSources },
  reject: { id: "review-reject", what: "退回這筆", keys: same("R"), press: reviewPress("r"), sources: reviewSources },
};

const librarySources = [renderer("hooks/use-library-keys.ts")];

export const libraryShortcutRows: Readonly<Record<LibraryKey, LibraryShortcutRow>> = {
  next: { id: "library-next", what: "選下一篇論文", keys: same("J", "↓"), presses: [reviewPress("j"), reviewPress("ArrowDown")], sources: librarySources },
  previous: { id: "library-previous", what: "選上一篇論文", keys: same("K", "↑"), presses: [reviewPress("k"), reviewPress("ArrowUp")], sources: librarySources },
  open: { id: "library-open", what: "在分頁裡打開選取的論文", keys: same("Enter"), presses: [reviewPress("Enter")], sources: librarySources },
  details: { id: "library-details", what: "顯示或收起選取論文的詳細資料", keys: same("Space"), presses: [reviewPress(" ")], sources: librarySources },
  search: { id: "library-search", what: "跳到搜尋欄", keys: same("/"), presses: [reviewPress("/")], sources: librarySources },
  escape: { id: "library-escape", what: "先清除搜尋，再取消選取", keys: same("Esc"), presses: [reviewPress("Escape")], sources: librarySources },
};

export const shortcutSheetRow: ShortcutRow = {
  id: "shortcut-sheet",
  what: "打開這份快捷鍵說明（不在輸入欄位時）",
  keys: same("?"),
  sources: [renderer("hooks/use-shortcut-sheet.ts")],
};

export const shortcutSections: readonly ShortcutSection[] = [
  {
    id: "app",
    title: "整個 App",
    rows: [
      shortcutSheetRow,
      readerShortcutRows.undo,
      readerShortcutRows.redo,
      readerShortcutRows.search,
      readerShortcutRows["next-tab"],
      readerShortcutRows["previous-tab"],
      readerShortcutRows["close-tab"],
      {
        id: "dismiss",
        what: "關閉選單、提示、通知或這份說明",
        keys: same("Esc"),
        sources: [renderer("hooks/use-dismiss.ts"), renderer("ui/IconButton.tsx"), renderer("hooks/use-toast.ts")],
      },
    ],
  },
  {
    id: "library",
    title: "書庫",
    rows: [
      libraryShortcutRows.next,
      libraryShortcutRows.previous,
      libraryShortcutRows.open,
      libraryShortcutRows.details,
      libraryShortcutRows.search,
      libraryShortcutRows.escape,
    ],
  },
  {
    id: "reader",
    title: "閱讀",
    rows: [
      readerShortcutRows["reading-mode"],
      {
        id: "drag-handle",
        what: "在側欄邊緣的拖曳把手上，調整側欄寬度",
        keys: same("←", "→"),
        sources: [renderer("ui/DragHandle.tsx")],
      },
    ],
  },
  {
    id: "review",
    title: "確認 AI 的論點",
    rows: [reviewShortcutRows.next, reviewShortcutRows.previous, reviewShortcutRows.confirm, reviewShortcutRows.edit, reviewShortcutRows.reject],
  },
  {
    id: "forms",
    title: "選單與欄位",
    rows: [
      { id: "menu-move", what: "在右鍵選單裡移動", keys: same("↑", "↓", "Home", "End"), sources: [renderer("library/PopupMenu.tsx")] },
      { id: "menu-close", what: "關閉右鍵選單", keys: same("Esc", "Tab"), sources: [renderer("library/PopupMenu.tsx")] },
      {
        id: "search-palette",
        what: "在搜尋框裡：上下選、前往、關閉",
        keys: same("↑", "↓", "Enter", "Esc"),
        sources: [renderer("search/SearchPalette.tsx")],
      },
      { id: "folder-rename", what: "改資料夾名稱時：儲存或取消", keys: same("Enter", "Esc"), sources: [renderer("library/CollectionNav.tsx")] },
      { id: "paper-details-form", what: "編輯論文資料時：儲存或取消（摘要裡 Shift+Enter 換行）", keys: same("Enter", "Esc"), sources: [renderer("library/PaperDetails.tsx")] },
      {
        id: "claim-form",
        what: "修改或退回論點時：取消",
        keys: same("Esc"),
        sources: [renderer("review/ClaimEditForm.tsx"), renderer("ui/RejectForm.tsx")],
      },
      {
        id: "comparison-form",
        what: "比較表改名或改寫問題時：儲存或取消",
        keys: same("Enter", "Esc"),
        sources: [renderer("comparisons/ComparisonEditor.tsx"), renderer("comparisons/ComparisonGrid.tsx")],
      },
      { id: "summary-form", what: "修改 AI 摘要時：取消", keys: same("Esc"), sources: [renderer("summary/SummaryActions.tsx")] },
    ],
  },
  {
    id: "agent",
    title: "AI 對話",
    rows: [
      {
        id: "terminal-copy",
        what: "複製選取的文字、貼上",
        keys: { mac: ["⌘C", "⌘V"], other: ["Ctrl+C", "Ctrl+V"] },
        sources: [renderer("hooks/use-agent-terminal.ts")],
      },
    ],
  },
];

export function keyPlatform(platform: string): KeyPlatform {
  return platform === "darwin" ? "mac" : "other";
}

export function shortcutSources(sections: readonly ShortcutSection[] = shortcutSections): ReadonlySet<string> {
  return new Set(sections.flatMap((section) => section.rows.flatMap((row) => row.sources)));
}
