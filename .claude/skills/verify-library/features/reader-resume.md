# Reopen a paper where you left it

Each paper reopens on the page, zoom, scroll position and page layout you left it at, also after the app restarts. Other papers keep their own place.

## Sub-features

- While you read, zotero/reader reports its view (page, zoom, scroll position, scroll and spread mode). `viewStateHandler` in `packages/reader-bridge/src/view-state.ts` reads the main pane's view and drops fields it does not know.
- The reader screen keeps the latest view of each paper in `localStorage` under `kowhai.reader.views` (`apps/desktop/src/renderer/reader/view-memory.ts`), the 200 papers read most recently, on this computer only.
- Opening a paper again (file picker, 開始閱讀 or the library) hands that view to zotero/reader as `primaryViewState`. A quote jump still starts at the highlight it jumps to.

## How to get to it (user POV)

Open a long PDF, zoom in and go to page 5. Quit the app and start it again: the PDF is open on page 5 at the same zoom.

## Driving it with Playwright Electron

`pnpm verify --feature reader-resume`. The driver uses its own profile:

1. Opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf`, clicks the reader's Zoom In twice and Next Page four times; `reader-page` shows 5. Screenshot `reader-resume-left`.
2. Restarts the app with the same profile, which opens the paper by itself ([last-place.md](last-place.md)): `reader-page` shows 5 and page 5 is as wide as before. Screenshot `reader-resume-reopened`.
3. Opens `sample-paper.pdf` (page 1), then the eight-page paper again (page 5).

End state that proves it: six passing checks and the two screenshots.

## Gotchas

- The memory is per computer and not synced; a second computer starts at page 1.
- Page width is read from the viewer's `.page[data-page-number]` box inside the two nested frames.
