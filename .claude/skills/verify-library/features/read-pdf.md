# Read a PDF and highlight it

The reader screen (閱讀器 in the icon rail). The user picks a PDF with "開啟 PDF". It opens in zotero/reader (toolbar, annotation sidebar, pages). A highlight made with the reader's highlight tool comes back to Kowhai as data and shows as an annotation card in the "標註" panel on the right.

## Sub-features

- `reader-empty` is shown before any PDF is open; its "選擇 PDF" button and the bar's "開啟 PDF" are both labels for the visually hidden file input `open-pdf`. After a pick, `open-pdf-name` shows the file name and the top bar reads 閱讀器 / file name.
- `reader-frame` is the iframe that loads `zotero-reader/reader.html` from the app's own files. A new pick makes a new frame.
- Each annotation the reader saves becomes one `annotation-event` in `annotation-events`, an `AnnotationItem` card with `data-type` (the reader's type, such as `highlight`), `data-page` (the page label) and the quoted text. Deleting it in the reader removes it from the list. Cards are saved to the library, so they come back after a restart; saving, recolouring and deleting are covered by [annotate-pdf](annotate-pdf.md).
- The reader screen stays mounted while other screens show, so an open PDF and its annotations survive moving to the library and back.
- If the reader sends data that does not pass the zod check in `packages/reader-bridge`, `reader-error` shows the error.

## How to get to it (user POV)

Start Kowhai, click 閱讀器 in the icon rail (or "開啟 PDF" on the library screen), click "選擇 PDF", pick a PDF. Click the highlight tool in the reader's toolbar (the boxed A), then drag across a line of text.

## Driving it with Playwright Electron

`pnpm verify --feature read-pdf`. The driver clicks `nav-reader`, sets `apps/desktop/e2e/fixtures/sample-paper.pdf` on `open-pdf`, waits for the line "People and agents read this sentence together." in the PDF text layer (two nested frames: `reader-frame`, then the reader's `viewer.html` frame), clicks `.toolbar-button.highlight` inside the reader, drags across that line with the mouse, and waits for `annotation-event`.

End state that proves it: seven passing checks (the event check reads `data-type="highlight"`, `data-page="1"` and the quote), `read-pdf-opened.png` shows the sample page in the reader, `read-pdf-highlighted.png` shows the yellow highlight, the reader's sidebar entry and the matching line on the right.

## Gotchas

- The reader's text layer is positioned with the PDF's own font metrics, so a drag inside the span's box can stop a few letters short of the end. Check the start of the quoted text, not the whole line.
- zotero/reader's `createReader` can be called once per frame, which is why each pick makes a new frame.
- Highlights are saved, so the driver relies on verify's fresh user data folder to start with no cards.
- The sample PDF is 1 page of Helvetica text made for these tests. Its text is in the file as plain strings.
