# Keep text boxes, image areas and ink

The reader: a paper's tab in the top bar. Besides highlights, zotero/reader's toolbar can draw a text box (`.toolbar-button.text`), mark an image area (`.toolbar-button.area`) and draw with a pen (`.toolbar-button.ink`). All three are saved to the library through Electron main like highlights, sync to other computers, go into exports, and are drawn again when the paper is reopened.

## Sub-features

- Each one gets an `annotation-event` card whose `data-type` is `text`, `image` or `ink`. The card shows 文字框, 圖片區域 or 手繪.
- A text box's words are its comment. Typing in the card's `annotation-comment` box (placeholder 文字框的文字…) and leaving it saves them, and the reader shows them inside the box.
- Ink is stored as its strokes and pen width; erasing part of a stroke in the reader replaces the stored stroke.
- An image area stores only its rectangle. zotero/reader keeps it without a picture.
- `annotation-unsupported` now appears only for an annotation whose position can't be read.

## How to get to it (user POV)

Press 開啟 PDF and pick a PDF. Pick the pen and draw a line, pick the area tool and drag a box, pick the text tool and click on the page, then type words into the new card's comment box. Quit Kowhai, start it again, open the same PDF: all three are back on the page and in the panel.

## Driving it with Playwright Electron

`pnpm verify --feature annotate-shapes`. The driver uses its own temporary user data folder and starts the app twice. In the first run it opens `apps/desktop/e2e/fixtures/sample-paper.pdf`, drags with the ink tool and then the area tool across page 1, clicks lower down with the text tool, fills the text card's `annotation-comment` with "Check the second figure" and blurs it. In the second run it opens the same PDF and reads the cards and the annotations zotero/reader holds (`apps/desktop/verify/zotero-marks.mjs`; its sidebar has no annotations view).

End state that proves it: nine passing checks; `annotate-shapes-made.png` shows three cards (圖片區域, 手繪, 文字框 with its words); `annotate-shapes-reopened.png`, after the restart, shows the same three cards and the three marks on the page.

## Gotchas

- Clicking an active tool turns it off, so check for the `active` class before clicking.
- The pen needs a drag with several mouse moves; a single jump draws nothing.
- Point at the page through its locator (`hover`/`click` with a `position`), not through `page.mouse` and a bounding box. On a small screen (1024×768, as on Windows CI) the reader's frames scroll sideways and a bounding box no longer matches where the page is drawn.
