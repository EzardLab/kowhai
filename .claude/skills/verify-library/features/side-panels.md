# Side panel widths

Every side panel can be made wider or narrower by dragging the edge between it and the main content.

## Sub-features

- Handles, one per panel: `panel-resize-folders` (資料夾), `panel-resize-notes-papers` and `panel-resize-notes-quotes` (筆記), `panel-resize-review-quote` (待確認), `panel-resize-reader-annotations` (標註 in the reader) and `panel-resize-agent` (AI 對話). zotero/reader's own sidebar has its own handle; see [reader-layout](reader-layout.md).
- Each panel has a smallest width (`apps/desktop/src/renderer/shell/panel-widths.ts`), and dragging leaves the content beside it 320 px. When the window gets too narrow, panels shrink on screen and the saved widths stay.
- With a handle focused, the left and right arrow keys move it 10 px. A double click brings that panel's default width back.
- Each width is kept in `localStorage` (`kowhai.panel.<id>`) and set at start as the CSS variable `--panel-<id>`.

## How to get to it (user POV)

Move the mouse to the edge of a side panel until the pointer turns into a resize arrow, and drag.

## Driving it with Playwright Electron

`pnpm verify --feature side-panels`. The driver starts the app with its own profile and a copy of `e2e/fixtures/review-library.kowhai` at 1440 × 900, drags the edge of all six panels, restarts to check the 資料夾 width was kept, and double clicks its edge to reset it.

End state that proves it: eight passing checks and screenshots `side-panels-library.png`, `side-panels-notes.png`, `side-panels-review.png` and `side-panels-reader.png`.

## Gotchas

- The handle must be a direct child of the panel, and the content it trades width with the panel's next (left panels) or previous (right panels) sibling.
- The icon rail and the 資料夾 list that opens over the papers keep their fixed widths.
