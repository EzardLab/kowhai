# Reader view: two pages, right-click menu

The reader: a paper's tab in the top bar. The reader bar, at the right end of the top bar while a paper is on screen, has "單頁", "雙頁" and "更多檢視". Right-clicking a page opens a menu with zoom, spreads, scrolling and split view; right-clicking a highlight opens zotero/reader's own annotation menu.

## Sub-features

- `reader-spread-single` and `reader-spread-double` set zotero/reader's `spreadMode` (0 and 1). The pressed one (`aria-pressed="true"`) follows the spread mode zotero/reader reports in `onChangeViewState`. Both are disabled until the PDF has loaded and while scrolling sideways, where PDF.js ignores spreads.
- `reader-view-more` opens zotero/reader's own Appearance popup (scrolling, spreads, split view, themes).
- zotero/reader's web build turns off its right-click menu on the page. `watchViewContextMenus` in `packages/reader-bridge/src/boundaries/reader-view.ts` listens for `contextmenu` in each PDF view's frame (split view included) and opens zotero/reader's own menu (`.context-menu`) with the items from `viewMenu` (`packages/reader-bridge/src/view-menu.ts`): 複製 (only with selected text), 放大, 縮小, 自動縮放, 符合頁寬, 符合頁高, 單頁, 雙頁, 雙頁（第一頁單獨）, 垂直捲動, 水平捲動, 平鋪捲動, 左右分割畫面, 上下分割畫面, 更多檢視選項….
- On a highlight (and with no text selected) it selects the highlight and opens zotero/reader's annotation menu instead: colours, comment, Delete and the rest. Deleting there goes through the usual save path, so the card in the "標註" panel goes away.
- While a text box annotation is being edited, the browser's own menu is left alone.

## How to get to it (user POV)

Open a PDF. Press 雙頁 in the bar above the reader to see two pages side by side, or right-click anywhere on a page and pick 雙頁. Right-click a highlight to recolour or delete it.

## Driving it with Playwright Electron

`pnpm verify --feature reader-view`. Two runs, each with its own temporary user data folder. The first opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf`, presses 雙頁, right-clicks the first page, reads the menu, picks 單頁, then presses 更多檢視. The second opens `sample-paper.pdf`, highlights "People and agents read", right-clicks the highlight and picks Delete.

End state that proves it: ten passing checks; `reader-view-double.png` shows pages 1 and 2 side by side with 雙頁 pressed; `reader-view-menu.png` shows the right-click menu; `reader-view-options.png` shows zotero/reader's Appearance popup; `reader-view-annotation-menu.png` shows the annotation menu over the yellow highlight.

## Gotchas

- PDF.js marks spreads with `.spread` wrappers in `viewer.html`; with one page per row there are none.
- zotero/reader's annotation menu is in English (its own strings); the view menu is in Traditional Chinese like the rest of Kowhai.
- Rotating pages is not in the menu: zotero/reader hands rotation to the host to rewrite the PDF file, which Kowhai does not do.
