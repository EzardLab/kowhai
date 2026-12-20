# Copy citations and export a paper's note

Gets work out of Kowhai: a paper's reference, a highlight with its page, and the paper's note.

## Sub-features

- A paper's details in the library have 引用與匯出 (`paper-citation-actions`): `paper-copy-apa` (複製 APA) and `paper-copy-bibtex` (複製 BibTeX) put the reference on the clipboard; `citation-message` says what was copied.
- Right-click a paper's row: the menu (`paper-menu`) ends with 引用 → 複製 APA 引用 and 複製 BibTeX. `paper-folder-message` says what was copied.
- A highlight card in the reader's 標註與論點 panel has `annotation-copy-citation`. It copies `"quote" (Author, Year, p. N)`; `annotation-copy-message` confirms. Marks with no words (images, ink) have it disabled.
- `paper-export-note` (匯出筆記 (.md)) asks where to save, then writes one Markdown file: title, APA reference, the note, the quoted highlights with their page and the confirmed claims only. Cancelling the dialog writes nothing and says nothing.
- Electron main formats everything (`apps/desktop/src/main/citations.ts`, using the BibTeX writer and note-to-Markdown logic of `packages/versions`), writes the clipboard and the file; the renderer reaches it through `window.kowhai.citations`.

## How to get to it (user POV)

Click 書庫, click a paper to open its details, or right-click its row. In the reader, open a paper and look at the highlight cards in the right panel.

## Driving it with Playwright Electron

`pnpm verify --feature copy-citations`. The driver seeds a paper with two authors, a DOI, a highlight on page 6, a confirmed claim and a note, copies APA, BibTeX and the highlight, and exports the note. `KOWHAI_NOTE_EXPORT_FOLDER` skips the save dialog and saves there.

End state that proves it: four passing checks, the screenshots `copy-citations-apa`, `copy-citations-menu`, `copy-citations-export`, `copy-citations-quote` and the exported `copy-citations-note.md`.

## Gotchas

- Read the clipboard from main (`app.evaluate(({ clipboard }) => clipboard.readText())`), not from the page.
- The highlight card shows once the PDF is open; wait for its `data-page`.
