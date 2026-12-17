# Two-column navigation

The left edge of the window: a narrow icon rail for moving between screens, and on the library screen only, a 資料夾 column for picking which papers the list shows. Built from the mockup Ezard picked (https://claude.ai/artifact/M42P3q6BHDoAyRwgbATt72).

## Sub-features

- Icon rail `app-nav`, 48 px: `nav-library` (書庫), `nav-reader` (閱讀器), the library-section screens (`nav-import`, `nav-notes`), a divider, the paused AI screens in `rail-paused` (`nav-review` 待確認, `nav-find-papers` 找論文), and at the bottom `nav-versions` and `nav-sync` (with a dot in the sync state's colour). Each button has its name as `aria-label`, and the `.rail-tip` beside it shows the name (and a detail, such as the open PDF) on hover or keyboard focus. Icons come from each view's `icon` path (`shell/view-registry.ts`) and `shell/rail.ts`.
- 資料夾 column `folder-column`, only on the library screen: `nav-all-papers` (全部論文, all papers), `nav-unfiled` (未分類, papers in no folder; an empty one says 每篇論文都在資料夾裡了。), then the folder tree from [folder-organizing](folder-organizing.md). The top bar reads 書庫 / 全部論文, 書庫 / 未分類 or 書庫 / the folder's path. Leaving and coming back keeps the chosen folder.
- Folding: clicking 書庫 while on the library, or « (`folder-collapse`), hides the column. A 資料夾 button (`folder-peek`, with the current folder's name) then sits above the list and opens the same folders as a list over it (`folder-popover`). Picking a folder, Escape or a click outside closes it; 固定在左邊 (`folder-pin`) brings the column back.
- Narrow windows (under 960 px) always use the 資料夾 button, and the column comes back when the window is wide again.
- Narrow windows also hide the 選中的論文 panel (`library-detail`) so the list keeps the width. Picking a paper opens the panel over the list (`data-overlay="true"`); × (`library-detail-close`), Escape or a click outside closes it, and the paper stays selected. Wide windows show the panel beside the list as before.
- The reader has no column and no 資料夾 button, so the PDF keeps the width.

## How to get to it (user POV)

Start Kowhai: the rail is on the left and the 資料夾 column beside the library. Hover an icon for its name. Click 書庫 again to fold the column away.

## Driving it with Playwright Electron

`pnpm verify --feature two-column-nav`. The driver starts the app with its own profile at 1280 × 800 and opens `#/library?sample`. It checks the rail width, the paused group, the 全部論文 count and a tooltip, picks 機器學習 and reads the top bar, goes to the reader and back, folds the column, opens and closes the list (pick, Escape), pins it back, then shrinks the window to 900 × 760, opens the list, clicks outside, picks a paper to open its panel over the list, presses Escape and widens the window again.

End state that proves it: twenty passing checks and screenshots `nav-rail-and-folders.png` (rail, column with 機器學習 chosen), `nav-folder-popover.png` (column folded, list open over the papers) `nav-narrow-popover.png` and `nav-narrow-detail.png` (narrow window, paper panel over the list).

## Gotchas

- Clicking `nav-library` while already on the library folds the column instead of showing all papers. Drivers use `verify/features/library-nav.mjs`: `openLibrary` makes sure the column is shown and `showAllPapers` clicks `nav-all-papers`.
- Only one of `folder-column` and `folder-popover` is in the page at a time, so `nav-all-papers` and the folder testids are unique.
