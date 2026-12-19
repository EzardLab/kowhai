# Read several papers in tabs

Each paper opens in its own tab in the reader bar. Switching tabs keeps every paper where it was.

## Sub-features

- A file pick, 開始閱讀, the shelf and a quote jump open a paper in a new tab, or go to its tab when it is already open (`apps/desktop/src/renderer/reader/reader-tabs.ts`).
- ＋ (`reader-tab-new`) shows the picker page with the library shelf. The tabs stay open behind it.
- × or a middle click closes a tab, and its neighbour opens. After the last one closes the reader is empty, and stays empty when you come back to it.
- The three papers used most recently stay loaded. Older tabs keep their place in the bar (`data-loaded="false"`) and load again, at the page they were left on, when you go to them.
- Each tab has its own `PaperPane`: PDF frame, 標註 panel, errors and view mode. Reading mode and the 標註 panel being open are shared by every tab.

## How to get to it (user POV)

Open a PDF in the reader, press ＋ and open another one. Click the tabs to go between them.

## Driving it with Playwright Electron

`pnpm verify --feature reader-tabs`. The driver uses its own profile:

1. Opens the eight-page paper, goes to page 5, opens `sample-paper.pdf` and goes back: page 5. Screenshot `reader-tabs-two`.
2. Opens two copies of the sample paper: `sample-paper.pdf` is unloaded. Screenshot `reader-tabs-four`.
3. Goes to both unloaded tabs: they load again, the eight-page paper on page 5.
4. Presses ＋ (screenshot `reader-tabs-new`), then closes every tab: `reader-empty`.

End state that proves it: six passing checks and the three screenshots.

## Gotchas

- `reader-frame`, `reader-panel`, `reader-body` and `open-pdf-name` belong to the tab on screen. Loaded tabs behind it use `reader-frame-idle`, `reader-panel-idle` and `reader-body-idle`. Ids inside the 標註 panel, such as `annotation-event`, repeat in every loaded tab, so look for them inside `reader-pane`.
- Tabs behind the open one are hidden with `visibility`, not `display`, so zotero/reader keeps its size and scroll position.
- The open tabs are not kept after a restart yet. Only the last paper opens again ([last-place.md](last-place.md)).
