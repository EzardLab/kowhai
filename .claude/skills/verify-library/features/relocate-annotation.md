# Relocate a highlight that lost its place

The reader: a paper's tab in the top bar. When a paper opens, a stored highlight whose words are no longer on its page gets a "需重新定位" tag on its card in the "標註" panel. The card then has a "重新定位" button that finds the words again and moves the highlight there.

## Sub-features

- `annotation-relocate` (重新定位) shows only on a card with `data-relocate="yes"`.
- Pressing it calls `AnnotatedReader.relocate` in `packages/reader-bridge`: `anchorQuote` reads the page count and each page's text positions from the PDF.js viewer, tries the stored page first and then the pages around it (+1, −1, +2, …), and finds the saved quote ignoring whitespace. Between repeats it picks the one whose surrounding words best match the saved prefix and suffix.
- The new rectangles come from the text positions, one per line, sized like zotero/reader's own highlight boxes. The session stores the move as remove and add through `reader:remove-annotation` and `reader:add-annotation`, the reader redraws the highlight under the same reader id, and the highlight is selected (`.annotation.selected` in the reader's sidebar). The card's `data-page` changes and `data-relocate` becomes `no`.
- When the words are on no page, nothing is stored. The card's tag says "找不到這段文字", `data-relocate` becomes `missing` and the button goes away.

## How to get to it (user POV)

Open a PDF that has a highlight marked 需重新定位 (for example after the PDF was replaced by another version). Press 重新定位 on its card: the reader jumps to the words and the highlight sits on them again.

## Driving it with Playwright Electron

`pnpm verify --feature relocate-annotation`. The driver uses its own temporary user data folder. It opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf`, then stores two highlights through `window.kowhai.reader.addAnnotation`: one quoting "Quote this line from the sixth page." but placed on page 3, and one quoting words the paper does not have. It opens the PDF again so both cards are marked, presses 重新定位 on each, reads the moved highlight back with `window.kowhai.reader.openPaper` and compares its rectangle with the line's position from `PDFViewerApplication.pdfDocument`. It then restarts the app and opens the PDF again.

End state that proves it: seven passing checks, one of them that page 6's text layer shows the moved line inside the PDF viewer; `relocate-marked.png` shows both cards tagged 需重新定位; `relocate-moved.png` shows the first card on 第 6 頁 and the yellow box sitting on the sixth page's line; `relocate-not-found.png` shows the second card saying 找不到這段文字; `relocate-reopened.png` shows the moved highlight still on 第 6 頁 after the restart.

## Gotchas

- Highlights are stored straight through the IPC call, so the PDF has to be opened a second time for the reader screen to load and check them.
- The moved highlight gets a new library id (moves are remove and add), so match cards by their words, not by `data-id`.
- On macOS the PDF viewer can get a resize just after the jump, and pdf.js then scrolls back to the place it last recorded. The bridge has pdf.js record the new place right after each programmatic jump (`settleViewerLocation`), and the driver checks the line is on screen, not only selected.
