# Make room for the PDF

The reader can give most of the window to the PDF: the "標註" panel and zotero/reader's own sidebar can both be hidden, and the app keeps them as you left them.

## Sub-features

- `reader-panel-toggle` in the reader bar (right end of the top bar): "收起標註欄" hides `reader-panel`; "顯示標註欄 · N" (N annotations) shows it again. `aria-pressed` says whether the panel is shown.
- zotero/reader's sidebar (Toggle Sidebar, its thumbnails and outline views, its width) reports its changes through `sidebarCallbacks` in `packages/reader-bridge/src/layout.ts`; the next paper opens with the same sidebar.
- Both are kept in `localStorage` under `kowhai.reader.layout` (`apps/desktop/src/renderer/reader/layout-memory.ts`), on this computer only. A fresh profile starts with the sidebar closed on thumbnails and the panel shown. The sidebar has no annotations view: `readerCss` in `packages/reader-bridge/src/reader-css.ts` hides `#viewAnnotations`, because the 標註 panel already lists every annotation. A saved layout that pointed at annotations opens closed on thumbnails.
- The panel beside the PDF uses the `reader-panel-width` token (288 px), so the reader's toolbar fits a 1200 px window without a sideways scroll bar.

## How to get to it (user POV)

Open a PDF, click "收起標註欄" and the reader's sidebar button at the top left. Quit and start the app, open a PDF: both stay hidden.

## Driving it with Playwright Electron

`pnpm verify --feature reader-layout`. The driver uses its own profile and `apps/desktop/e2e/fixtures/eight-page-paper.pdf`:

1. Opens the PDF: panel shown, sidebar closed, the reader document has no sideways overflow. Screenshot `reader-layout-default`.
2. Hides the panel, opens the sidebar: thumbnails are selected and there is no annotations tab. Screenshot `reader-layout-thumbnails`. Closes the sidebar: the PDF view is more than 200 px wider than at step 1 and 150 px wider than with the sidebar open.
3. Restarts and opens the PDF again: both still hidden, same width. Screenshot `reader-layout-roomy`. Then shows the panel again.

End state that proves it: every check passes and the three screenshots.

## Gotchas

- The sidebar sits inside the reader frame, so its width changes the inner `viewer.html` frame, not `reader-frame`.
