# Save, recolour, comment and delete highlights

The reader: a paper's tab in the top bar. Highlights and underlines made in zotero/reader are saved to the library through Electron main, so they are still there after the app restarts. Each card in the "標註" panel has a "前往" button, five colour swatches, a "刪除" button and a comment box.

## Sub-features

- Opening a PDF calls `window.kowhai.reader.openPaper` with the file's SHA-256. Main finds the paper with that hash in the library, or adds one (title = file name without `.pdf`), and returns its saved annotations, which the reader draws again.
- A new highlight, underline or note goes to main as `reader:add-annotation`; a change of type, colour or comment as `reader:update-annotation`; a delete as `reader:remove-annotation`. Main writes them through `packages/core` with the user's id as the author.
- Each `annotation-event` card carries `data-id`, `data-color` and `data-relocate` (`yes` when the saved quote can no longer be found on the page; the card then shows a "需重新定位" tag).
- `annotation-color` buttons (one per colour, with `data-color`: `#ffd400`, `#ff6666`, `#5fb236`, `#2ea8e5`, `#a28ae5`) recolour the annotation; `aria-pressed` marks the current colour.
- `annotation-go` (前往) scrolls the reader to the annotation and selects it; zotero/reader marks it selected (read from its state by `apps/desktop/verify/zotero-marks.mjs`, since its sidebar has no annotations view).
- `annotation-delete` removes the annotation from the library and from the reader.
- `annotation-comment` is the comment box. Leaving it (blur) saves the trimmed text as the annotation's comment through `reader:update-annotation`; zotero/reader holds the same comment. A comment typed in the reader's own annotation popup comes back into the box.
- Text boxes, image areas and ink are saved too; see [annotate-shapes.md](annotate-shapes.md). Only an annotation with no readable position is removed, and `annotation-unsupported` says how many.

## How to get to it (user POV)

Press 開啟 PDF, pick a PDF, highlight a line with the reader's highlight tool. Press 前往 to jump back to it, type a comment in the box under its card, pick a colour or press 刪除. Quit Kowhai, start it again, open the same PDF: the highlight and its colour are back.

## Driving it with Playwright Electron

`pnpm verify --feature annotate-pdf`. The driver uses its own temporary user data folder and starts the app twice. In the first run it opens `apps/desktop/e2e/fixtures/sample-paper.pdf`, turns on `.toolbar-button.highlight` once, drags across "People and agents read…" and "A highlight on the line above…", clicks `annotation-go` on the second card then the first (checking `.annotation.selected` in the reader each time), types a comment into the first card's `annotation-comment` and blurs it, clicks the green `annotation-color` on the first card and `annotation-delete` on the second. In the second run it opens the same PDF and reads the cards.

End state that proves it: eleven passing checks; `annotate-pdf-go.png` shows the first highlight selected in the reader; `annotate-pdf-edited.png` shows one green card with its comment; `annotate-pdf-reopened.png`, after the restart, shows the same green card and comment with `data-relocate="no"` and the green highlight in the reader.

## Gotchas

- The highlight tool stays on after a drag. Clicking `.toolbar-button.highlight` again turns it off, so check for the `active` class before clicking.
- Each run needs its own user data folder, or highlights from an earlier run come back.
