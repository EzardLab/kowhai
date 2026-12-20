# Reading status

Each paper is 未讀, 閱讀中 or 已讀 for the person using the app. The library shows it on every line, filters to unread papers, and the paper's details set it by hand. The reader sets it on its own.

## Sub-features

- `library-row-reading` on every `library-row`, with `data-reading` `unread`, `reading` or `read`.
- `library-unread-filter` (只看未讀) beside `library-search`, `aria-pressed` when on. With nothing left, `library-no-match` says so.
- In `paper-detail`, 閱讀狀態 (`paper-reading`, `data-reading` is the current status) with `paper-reading-unread`, `paper-reading-reading` and `paper-reading-read`. `paper-reading-error` says why a change failed.
- Opening a paper in the reader turns 未讀 into 閱讀中; a read paper stays read.
- Reaching the last page marks the paper 已讀, once per opening, for papers of two or more pages. A status set by hand after the paper was opened is never changed by the reader.

## How to get to it (user POV)

書庫, any paper line. Click a paper for its details. Open a PDF and page to its end.

## Driving it with Playwright Electron

`pnpm verify --feature reading-status`. The driver starts with the sample library, opens `eight-page-paper.pdf`, checks it reads 閱讀中, filters to unread papers, pages to page 8 and checks 已讀, sets 未讀 by hand, pages to the end again from the same reader tab and checks it stays 未讀.

End state that proves it: six passing checks and the screenshots `reading-unread-filter`, `reading-read` and `reading-set-by-hand`.

## Gotchas

- Clicking 開始閱讀 again reloads the paper, which is a new opening and turns 未讀 into 閱讀中. To go back to the reader without a new opening, click its tab (`reader-tab`).
- The status reaches the library through `library.listPapers`, reloaded on the `papers` change: wait for `data-reading` instead of reading it at once.
