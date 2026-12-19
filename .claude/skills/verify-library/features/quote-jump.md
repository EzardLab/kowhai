# Jump from a quote back to the PDF

A quote in a note links back to its highlight. Clicking it opens the reader at that place in the PDF.

## Sub-features

- Under each quote in a note: `note-quote-jump`, "第 N 頁 · 回到原文". It is not editable and keeps the cursor where it was.
- If the reader already has this paper's PDF open, the click switches to the reader and scrolls to the highlight (zotero/reader `navigate` with the highlight's id, or the page if the highlight has no id in the reader yet).
- If another paper is open, or none, the reader opens this paper's PDF from the copy kept on this computer (`papers/<sha256>.pdf` in the user data folder, filled when a PDF is opened, imported or synced) and starts at the highlight.
- If no copy is kept here, the reader shows `reader-notice` (why: no PDF yet, or not synced to this computer) and `reader-jump`: 「要跳到「論文」第 N 頁，請開啟這篇論文的 PDF。」 with a button to pick the PDF and `reader-jump-cancel`. When a PDF whose hash matches that paper opens, the reader starts at the highlight and the bar goes away. Another paper's PDF leaves the bar up and adds "現在開著的是另一篇論文。".
- The reader bar shows `reader-page` (第 N 頁, `data-page` counted from 1) for the page in view.

## How to get to it (user POV)

Highlight something in a paper, open 筆記, pick the paper, click "引用到筆記", then click "第 N 頁 · 回到原文" under the quote.

## Driving it with Playwright Electron

`pnpm verify --feature quote-jump`. The driver uses a fresh profile and `apps/desktop/e2e/fixtures/eight-page-paper.pdf`:

1. Open the PDF, highlight the line on page 6, scroll back to page 1 (`reader-page` reads 1 and the line is off screen).
2. Quote the highlight in the note; `note-quote-jump` reads "第 6 頁 · 回到原文". Screenshot `quote-jump-note`.
3. Click it: the reader shows with the highlighted line on screen and no `reader-jump`. Screenshot `quote-jump-landed`.
4. Restart, click the quote again: the reader opens the kept PDF at the line, with no `reader-jump`. Screenshot `quote-jump-stored`.
5. Delete the kept PDFs from the profile's `papers` folder, restart, click the quote: `reader-jump` asks for this paper's PDF and `reader-notice` says it is not on this computer. Screenshot `quote-jump-ask`.
6. Open the PDF: the line is on screen and the bar is gone. Screenshot `quote-jump-reopened`.

End state that proves it: seven passing checks and the five screenshots.

## Gotchas

- Navigating the reader while its frame is still hidden does nothing, because React runs effects before the switched screen has laid out. `navigate` waits until the frame has a size and two more animation frames have passed.
- Jumping to a highlight centres it, so the page shown in `reader-page` can be the page before the highlight's page. Check that the line is on screen, not the page number.
- When the PDF has to be picked, the jump waits for a file whose hash matches the paper.
- CI windows on macOS and Windows are small, so the reader shows pages about 190px tall and three pages fit on screen at once. The fixture has eight pages with the quote on page 6 so that page 1 and the quote can't both be in view.
