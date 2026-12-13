# Read a PDF and highlight it

The user picks a PDF with "Open a PDF". It opens in zotero/reader (toolbar, annotation sidebar, pages). A highlight made with the reader's highlight tool comes back to Kowhai as data and shows in "Annotations from the reader" on the right.

## Sub-features

- `open-pdf` is a file picker for PDFs. After a pick, `open-pdf-name` shows the file name.
- `reader-frame` is the iframe that loads `zotero-reader/reader.html` from the app's own files. A new pick makes a new frame.
- Each annotation the reader saves becomes one `annotation-event` in `annotation-events`, reading `<type> on page <label>: <quoted text>`. Deleting it in the reader removes it from the list.
- If the reader sends data that does not pass the zod check in `packages/reader-bridge`, `reader-error` shows the error.

## How to get to it (user POV)

Start Kowhai, click "Choose File" next to "Open a PDF", pick a PDF. Click the highlight tool in the reader's toolbar (the boxed A), then drag across a line of text.

## Driving it with Playwright Electron

`pnpm verify --feature read-pdf`. The driver sets `apps/desktop/e2e/fixtures/sample-paper.pdf` on `open-pdf`, waits for the line "People and agents read this sentence together." in the PDF text layer (two nested frames: `reader-frame`, then the reader's `viewer.html` frame), clicks `.toolbar-button.highlight` inside the reader, drags across that line with the mouse, and waits for `annotation-event`.

End state that proves it: seven passing checks, `read-pdf-opened.png` shows the sample page in the reader, `read-pdf-highlighted.png` shows the yellow highlight, the reader's sidebar entry and the matching line on the right.

## Gotchas

- The reader's text layer is positioned with the PDF's own font metrics, so a drag inside the span's box can stop a few letters short of the end. Check the start of the quoted text, not the whole line.
- zotero/reader's `createReader` can be called once per frame, which is why each pick makes a new frame.
- The sample PDF is 1 page of Helvetica text made for these tests. Its text is in the file as plain strings.
