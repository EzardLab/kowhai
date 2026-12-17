# Notes on a paper

One Tiptap note per paper, kept in the library's Yjs document so it saves as you type and syncs like the rest of the library.

## Sub-features

- Paper list `notes-paper-list`: one `notes-paper` button per paper with its byline and highlight count; the chosen one has `aria-pressed="true"`. Before a paper is chosen the right side shows `notes-pick`.
- Editor `note-editor` under `note-paper-title`, with `note-tool-bold`, `note-tool-italic`, `note-tool-heading` and `note-tool-bullets`. The buttons keep the cursor in the note.
- Highlights panel `note-annotations`: each highlight of the paper with "引用到筆記" (`note-quote-annotation`). A quote lands in the note as `note-quote` (a blockquote with `data-annotation-id`, `data-page` and `data-page-label`): the quoted words are in `note-quote-text`, and under them `note-quote-jump` reads "第 2 頁 · 回到原文" and opens the reader there ([quote-jump.md](quote-jump.md)).
- With no papers: `notes-empty` with a button to the library. If main refuses an edit, `notes-error` says so and the note reloads from the library.

## How to get to it (user POV)

Click 筆記 in the icon rail, then a paper on the left.

## Driving it with Playwright Electron

`pnpm verify --feature notes`. The driver starts its own profiles with `KOWHAI_SAMPLE_LIBRARY=1` (two sample papers, since import is not done yet) and `KOWHAI_SYNC_FOLDER` pointing at a shared temp folder:

1. Profile A: open `#/notes`, screenshot `notes-pick`, pick the first paper, type, make a word bold, quote the first highlight, screenshot `notes-written` (light and dark).
2. Sync A, restart A and check the note is unchanged.
3. Profile B syncs and gets the same note.
4. A and B each sync with no folder (offline), add a line at the end, then sync again, twice each way. Both notes now contain both lines; screenshots `notes-merged-a` and `notes-merged-b`.

End state that proves it: seven passing checks and the screenshots above.

## Gotchas

- `KOWHAI_SAMPLE_LIBRARY` only adds papers when the library is empty. It goes away once #2 import can fill a test library.
- The renderer writes notes into its own copy of the library; main accepts the update only if every change is inside a `note:` part (decision 0012). A test that writes anything else from the renderer will see the edit refused.
- Keyboard shortcuts to the start or end of a note differ by system (Cmd+End does nothing on macOS) and are unreliable under xvfb. The driver puts the cursor at the end of the note with the DOM selection and types there.
