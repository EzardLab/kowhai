# First run and the shortcut sheet

A new library opens on a welcoming start with three ways to add papers, and ? shows every keyboard shortcut.

## Sub-features

- With no papers, the library screen shows `library-empty` (`apps/desktop/src/renderer/library/FirstRun.tsx`): 歡迎使用 Kowhai, then three actions in this order, 匯入 Zotero (`first-run-zotero`), 開啟 PDF (`first-run-open-pdf`) and 用 DOI 或 arXiv 加入 (`first-run-identifier`), then `first-run-ai`, which says AI claims stay 待確認 until a person confirms them. The steps and the line are in `library/first-run.ts`.
- 匯入 Zotero and 用 DOI 或 arXiv 加入 go to the 匯入 screen and focus its export file picker (`import-file`) or its DOI field (`import-identifiers`), through `import/import-focus.ts`. 開啟 PDF opens the file picker, as the old empty-library button did.
- ? (with no Ctrl, ⌘ or Alt, and not while typing in an input, text area or editable note) or the 快捷鍵 button at the bottom of the rail (`nav-shortcuts`) opens `shortcut-sheet`. Esc, a click outside it or `shortcut-sheet-close` closes it.
- The sheet lists the rows of `apps/desktop/src/renderer/shell/shortcuts.ts`, one `shortcut-<id>` each, grouped in `shortcut-section-<id>`. On macOS it shows ⌘W and ⌘⇧F; elsewhere Ctrl+W and Ctrl+Shift+F. Ctrl+Tab is the same on both.
- `shell/shortcuts.test.ts` scans every renderer and reader-bridge file: a file that listens for keys (`onKeyDown`, `"keydown"`, `attachCustomKeyEventHandler`) must be a row's source, every reader shortcut and review key must have a row, and each row's sample press must reach its handler (`readerShortcut`, `reviewKey`).

## How to get to it (user POV)

Start Kowhai with a new profile: the library shows the three actions. Press ? to see the shortcuts.

## Driving it with Playwright Electron

`pnpm verify --feature first-run`. The driver uses its own empty profile:

1. Checks `library-empty`, its three buttons and `first-run-ai`. Screenshot `first-run`.
2. Clicks `first-run-identifier`: `import-screen` shows with `import-identifiers` focused. Back to 書庫, clicks `first-run-zotero`: `import-file` is focused. Back to 書庫, clicks `first-run-open-pdf`: the file picker opens.
3. Presses ? on the page: `shortcut-sheet` shows with Ctrl+Tab, Ctrl+Shift+Tab, Esc, ↑, Enter and the platform's close-tab and reading-mode keys. Screenshot `shortcut-sheet`. Esc closes it.
4. Clicks `nav-shortcuts`: the sheet opens; `shortcut-sheet-close` closes it.
5. Types ? in `import-identifiers`: the field gets it and no sheet opens.

End state that proves it: ten passing checks and the two screenshots.

## Gotchas

- Keys pressed while the PDF has focus stay inside the reader's frames, so ? there does nothing; the reader forwards only its own shortcuts.
- A new keyboard shortcut must add its row to `shortcuts.ts`, or `shortcuts.test.ts` fails.
