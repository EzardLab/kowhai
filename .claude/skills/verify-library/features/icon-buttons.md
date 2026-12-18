# Icon buttons

Tool buttons are icons with their name in a tooltip, so the bars stay short and nothing moves when a button changes state. Buttons whose action has consequences keep their words.

## Sub-features

- `IconButton` (`apps/desktop/src/renderer/ui/IconButton.tsx`): 28 px, `aria-label` is the name, `aria-description` the optional hint (a shortcut), `aria-pressed` for toggles, an optional count badge.
- The tooltip `icon-tip` is portalled to `document.body` with fixed position (`ui/tip-placement.ts` keeps it in the window and flips it above when there is no room below). It shows after 400 ms of hover (at once if another tip closed in the last 300 ms) and at once on keyboard focus; Escape, pointer down, blur, scroll, resize and leaving hide it (`hooks/use-hover-tip.ts`).
- Where: reader bar (`reader-spread-single`, `reader-spread-double`, `reader-view-more`, `reader-reading-mode`, `reader-panel-toggle`), highlight cards (`annotation-go`, `annotation-delete`), notes toolbar (`note-tool-*`), 資料夾 column (`folder-pin`, `folder-collapse`), the narrow-window paper panel (`library-detail-close`).

## How to get to it (user POV)

Open a PDF: the right end of the reader bar shows page, two-page and view-options icons, a divider, then reading mode and the panel toggle. Hover one or Tab to it to see its name.

## Driving it with Playwright Electron

`pnpm verify --feature icon-buttons`. Own profile with the sample library, 1440×900:

1. Opens `eight-page-paper.pdf`; checks the five reader bar buttons are icon-only, named, at least 28×28.
2. Hovers 閱讀模式: tooltip with name and shortcut, gone after the pointer leaves. Screenshots `icons-reader-hover-light/dark`.
3. Focuses 單頁 and presses Tab: the next button's name shows at once; Escape hides it.
4. Clicks the panel toggle: same box before and after, label becomes 顯示標註欄（N 個標註）. Screenshot `icons-reader-panel-hidden`.
5. Notes: first paper, the four format buttons are icons, 粗體 pressed after a click, hovering 斜體 names it. Screenshots `icons-notes-toolbar-light/dark`.
6. Library: collapse the folder column, open the 資料夾 list, 固定在左邊 brings the column back. Screenshot `icons-library`.

End state that proves it: six passing checks and six screenshots.
