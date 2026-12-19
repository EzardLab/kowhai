# Scrollbars

Every scroll area on Windows and Linux has a slim rounded thumb on a clear track. macOS keeps its own scrollbars.

## Sub-features

- `scrollbarCss(platform)` in `apps/desktop/src/renderer/design/scrollbar.ts` builds the CSS from the colour tokens: `line-strong` at rest, `ink-muted` on hover, `brand` while dragged. It is empty on macOS.
- `installTokens` adds it to the window. `ReaderScreen` passes it to zotero/reader as `css`, and `styleReader` puts it in the reader frame and each PDF view's frame.
- The agent terminal draws its own scrollbar; `use-agent-terminal.ts` gives it the same colours.

## How to get to it (user POV)

Open 書庫 with more papers than fit, or a PDF of several pages in 閱讀器. Hover the thumb, then drag it.

## Driving it with Playwright Electron

`pnpm verify --feature scrollbars`. Own profile: imports 20 papers, makes the window short, drags the list's thumb, then opens `eight-page-paper.pdf`.

End state that proves it: every check passes; `scrollbars-library-drag.png` shows the green thumb, and the `-light` and `-dark` screenshots show the thumb in the library and beside the PDF.

## Gotchas

- `scrollbar-color` or `scrollbar-width` on an element makes Chromium ignore the `::-webkit-scrollbar` styles there. Do not add them.
