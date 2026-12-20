# Read several papers in tabs

The top bar is a row of tabs, as in Zotero: the library first, then one tab for each open paper. Switching tabs keeps every paper where it was.

## Sub-features

- The first tab (`home-tab`) is the library and cannot be closed. The icon rail changes what it shows, and its name follows: 書庫, 匯入, 任務.
- 開啟 PDF, 開始閱讀, double-clicking a paper's line in the library and a quote jump open a paper in a new tab, or go to its tab when it is already open (`apps/desktop/src/renderer/hooks/use-reader-tabs.ts`, `reader/reader-tabs.ts`).
- × or a middle click closes a tab, and its neighbour opens. Closing the last one goes back to the first tab.
- Ctrl+Tab and Ctrl+Shift+Tab go round the first tab and the papers; Ctrl+W (⌘W on macOS) closes the paper on screen and does nothing on the first tab. They also work while the PDF has focus (`packages/reader-bridge/src/shortcuts.ts`, `hooks/use-tab-keys.ts`). In the AI 對話 terminal Ctrl+W stays the terminal's own key.
- Coming back to the library keeps the search text and the paper whose details were open, until another folder is picked or Kowhai closes (`library/library-view.ts`).
- The tabs come back after a restart, unloaded until you go to them (`localStorage` key `kowhai.reader.tabs`).
- Why a paper did not open (`reader-notice`, `reader-error`) shows in a line under the top bar, on every screen.
- The three papers used most recently stay loaded. Older tabs keep their place in the bar (`data-loaded="false"`) and load again, at the page they were left on, when you go to them.
- Each tab has its own `PaperPane`: PDF frame, 標註 panel, errors and view mode. Reading mode and the 標註 panel being open are shared by every tab.

## How to get to it (user POV)

Open a paper from the library, click the 書庫 tab and open another one. Click the tabs to go between them.

## Driving it with Playwright Electron

`pnpm verify --feature reader-tabs`. The driver uses its own profile:

1. Opens the eight-page paper, goes to page 5, opens `sample-paper.pdf` and goes back: page 5. Screenshot `reader-tabs-two`.
2. Opens two copies of the sample paper: `sample-paper.pdf` is unloaded. Screenshot `reader-tabs-four`.
3. Goes to both unloaded tabs: they load again, the eight-page paper on page 5.
4. Clicks the first tab (screenshot `reader-tabs-library`), opens the eight-page paper from the library: its tab, not a fifth one. Then Ctrl+Tab and Ctrl+Shift+Tab from inside the PDF, Ctrl+W closes the eight-page paper's tab.
5. Goes back to the library and double-clicks the eight-page paper's line: it opens in a new tab again. Screenshot `reader-tabs-double-click`. Then it closes every tab: the library.

End state that proves it: nine passing checks and the six screenshots.

## Gotchas

- `reader-frame`, `reader-panel`, `reader-body` and `open-pdf-name` belong to the tab on screen. Loaded tabs behind it use `reader-frame-idle`, `reader-panel-idle` and `reader-body-idle`. Ids inside the 標註 panel, such as `annotation-event`, repeat in every loaded tab, so look for them inside `reader-pane`.
- Tabs behind the open one are hidden with `visibility`, not `display`, so zotero/reader keeps its size and scroll position.
- After a restart only the paper that was on screen loads ([last-place.md](last-place.md)).
