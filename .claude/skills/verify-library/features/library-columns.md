# Library column widths

The PDF, author, year and journal columns of the library list can be made wider or narrower, and hidden or shown.

## Sub-features

- A drag handle sits on the left border of each column: `library-resize-pdf`, `library-resize-author`, `library-resize-year`, `library-resize-venue`. Dragging it gives one neighbour what the other loses. The title takes the space that is left, so the border beside it only changes the PDF column.
- A column stops at 40 px and the title at 120 px. When the window gets too narrow for the saved widths, the columns shrink on screen and the saved widths stay.
- With a handle focused, the left and right arrow keys move it 10 px.
- A double click on any handle brings every column back to its default width.
- A right click on the column heads, or the `library-choose-columns` button at the end of the head row, opens `library-columns-menu`: one ticked item per column (`data-item` is the column). 標題 is always shown. Choosing an item hides or shows that column, head and cells, and the title takes the room. A border handle then trades with the nearest shown column on its left. The choice is kept in `localStorage` (`kowhai.library.hidden-columns`, such as `pdf,venue`); the logic is in `shown-columns.ts`.
- The widths are kept in `localStorage` (`kowhai.library.columns`, such as `pdf:76,author:224`). The logic is in `apps/desktop/src/renderer/library/column-widths.ts`, the handles in `PaperTableFrame.tsx`.

## How to get to it (user POV)

Open 書庫 with papers in it, move the mouse to a line between two column heads and drag.

## Driving it with Playwright Electron

`pnpm verify --feature library-columns`. The driver starts the app with its own profile at 1440 × 900 on `#/library?sample`, drags two borders, checks the widths and that the list was not sorted, restarts to check they were kept, double clicks a border to reset them, hides 期刊 from the right-click menu and PDF from the column button, restarts to check they stay hidden, and shows them again.

End state that proves it: ten passing checks and screenshots `library-columns-before.png`, `library-columns-after.png` and `library-columns-hidden.png`.

## Gotchas

- The journal column and its handle are hidden when the list is narrower than 640 px; its saved width is kept.
- The column button sits in the marks column, which is hidden below 480 px; the right click still works there.
