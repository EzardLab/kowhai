# Library keyboard

The library's paper list can be used without the mouse.

## Sub-features

- `j` or `ArrowDown` selects the next paper, `k` or `ArrowUp` the previous one. With nothing selected, going down starts at the first paper and going up at the last. The selection stops at the ends and scrolls into view. Holding a key keeps moving.
- `Enter` opens the selected paper in its tab, the same as its 開始閱讀 button.
- `Space` hides or shows the selected paper's details. Moving keeps the details shown or hidden as they were; clicking a paper shows them again.
- `/` puts the cursor in 搜尋 (`library-search`).
- `Escape` clears the search first, also while typing in it (the cursor then leaves the box), and then the selection.
- Keys do nothing while typing in a field, a note or the AI terminal, with a menu or the folder popover open, or with Ctrl, Alt or Cmd held. `Enter` and `Space` on a focused button other than a paper's line press that button.
- The selected line has `data-selected="true"`; `aria-expanded` is true only while its details are shown.
- The logic is in `apps/desktop/src/renderer/library/library-keys.ts`, the listener in `apps/desktop/src/renderer/hooks/use-library-keys.ts`.

## How to get to it (user POV)

Open 書庫 with papers in it and press `j`.

## Driving it with Playwright Electron

`pnpm verify --feature library-keyboard`. The driver starts the app with its own profile at 1440 × 900, opens `eight-page-paper.pdf` and `sample-paper.pdf`, closes both tabs to get back to the library, then presses `j`, `Space`, `ArrowDown`, `k`, `Space`, `/`, types `jk`, presses `Escape` twice, then `k` and `Enter`.

End state that proves it: eight passing checks and screenshots `library-keyboard-details.png`, `library-keyboard-search.png` and `library-keyboard-enter.png`.

## Gotchas

- In `#/library?sample` the papers are placeholders, so `Enter` opens nothing there; the driver uses real PDFs.
- `Enter` uses the same open path as a double click on a line (pull request #175) once both are merged.
