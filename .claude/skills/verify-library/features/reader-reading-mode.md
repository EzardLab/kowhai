# Reading mode and narrow windows

The reader can hand the whole window to the PDF. "閱讀模式" hides the app's icon rail and zotero/reader's sidebar; under 1200 px wide the 標註 panel hides by itself so the page stays readable and the reader toolbar fits, while the 48 px icon rail stays unless reading mode is on.

## Sub-features

- `reader-reading-mode` in the reader bar (right end of the top bar), and the shortcut Ctrl+Shift+F (⌘⇧F on macOS), which also works while the PDF has focus (`watchReaderKeys` in `packages/reader-bridge/src/boundaries/reader-view.ts`, `readerShortcut` in `shortcuts.ts`). `aria-pressed` says whether reading mode is on. It is kept in `kowhai.reader.layout` as `readingMode`.
- While reading, the icon rail (`app-nav`) is hidden and zotero/reader's sidebar is closed; turning it off reopens the sidebar if it was open.
- `reader-body` carries `data-narrow="true"` under 1200 px (`narrowReaderQuery` in `apps/desktop/src/renderer/reader/reader-frame.ts`). There `reader-panel` starts hidden and the icon rail stays; `reader-panel-toggle` shows the panel over the PDF (`data-floats="true"`) without shrinking the page. The panel choice is not saved and resets when the window crosses 1200 px. `reader-reading-mode` works as in wide windows and is saved.

## How to get to it (user POV)

Open a PDF and click "閱讀模式" at the right of the reader bar, or press Ctrl+Shift+F. Make the window narrower than 1200 px: the annotation panel gets out of the way and the icon rail stays.

## Driving it with Playwright Electron

`pnpm verify --feature reader-reading-mode`. The driver uses its own profile and `apps/desktop/e2e/fixtures/eight-page-paper.pdf`:

1. At 1440×900: nav shown, PDF over 60% of the window. Screenshot `reading-1440-default`.
2. Clicks 閱讀模式: nav hidden, PDF over 75%. Screenshot `reading-1440-reading-mode`. Clicks in the PDF and presses the shortcut twice: nav comes back, then hides again.
3. Restarts: reading mode is still on; one click turns it off.
4. Resizes to 1000×760: icon rail shown, panel hidden, toolbar has no overflow, PDF over 90%. Screenshot `reading-1000-narrow`. Shows the panel: it floats, the PDF width does not change. Screenshot `reading-1000-panel`. 閱讀模式 hides the rail, a second click brings it back.

End state that proves it: seven passing checks and four screenshots.

## Gotchas

- Key events in zotero/reader's nested iframes don't reach the app window, so the shortcut is listened for in every inner document too.
