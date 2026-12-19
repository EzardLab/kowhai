# Notes on a paper

One Tiptap note per paper, kept in the library's Yjs document so it saves as you type and syncs like the rest of the library. It shows beside the PDF and in the paper's details in the library; both are the same note ([0026](../../../../docs/decisions/0026-notes-in-the-reader.md)).

## Sub-features

- Reader: the right panel has two sides, `reader-panel-marks` (標註與論點) and `reader-panel-note` (筆記). The note is in `reader-note` (`reader-note-idle` for a tab that is not on screen). The side you picked stays when you change tabs.
- Library: a paper's details (`paper-detail`) hold the note in `paper-note`. This is where a paper without a PDF gets its note.
- Both have the editor `note-editor` with `note-tool-bold`, `note-tool-italic`, `note-tool-heading` and `note-tool-bullets`. An empty note shows `note-hint`.
- `library-row-note` on a library line: this paper's note has text.
- `annotation-quote` (引用到筆記) on each highlight card puts the highlight at the end of the note, shows the note and leaves the cursor in a new line under the quote. A quote is a `note-quote` (a blockquote with `data-annotation-id`, `data-page` and `data-page-label`): the quoted words are in `note-quote-text`, and under them `note-quote-jump` reads "第 2 頁 · 回到原文" ([quote-jump.md](quote-jump.md)). AI claims: [claim-quote.md](claim-quote.md).
- If main refuses an edit, `notes-error` says so and the note reloads from the library.

## How to get to it (user POV)

Open a paper and click 筆記 at the top of the right panel, or click a paper in the library.

## Driving it with Playwright Electron

`pnpm verify --feature notes`. The driver starts its own profiles with `KOWHAI_SAMPLE_LIBRARY=1` (two sample papers without a PDF) and `KOWHAI_SYNC_FOLDER` pointing at a shared temp folder:

1. Profile A: click the first paper in the library (screenshot `notes-empty`), type, make words bold; the list marks the paper (`notes-library`). Open a PDF, click 筆記 and type beside it (`notes-reader`). All light and dark.
2. Sync A, restart A and check the note is unchanged.
3. Profile B syncs and gets the same note.
4. A and B each add a line at the end offline, then sync again, twice each way. Both notes now contain both lines; screenshots `notes-merged-a` and `notes-merged-b`.

## Gotchas

- With a paper tab open, the hidden reader keeps its own `note-editor`. Look inside `paper-note` or `reader-note`, never for a bare `note-editor`.
- `KOWHAI_SAMPLE_LIBRARY` only adds papers when the library is empty.
- The renderer writes notes into its own copy of the library; main accepts the update only if every change is inside a `note:` part (decision 0012). A test that writes anything else from the renderer will see the edit refused.
- Keyboard shortcuts to the start or end of a note differ by system (Cmd+End does nothing on macOS) and are unreliable under xvfb. The driver puts the cursor at the end of the note with the DOM selection and types there.
