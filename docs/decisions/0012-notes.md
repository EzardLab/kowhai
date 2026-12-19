# 0012: Notes are edited in a renderer copy of the library, and main accepts only note changes

Date: 2026-12-13. Phase 1 #4. Where notes are shown has changed: see [0026](0026-notes-in-the-reader.md).

## Context

The plan: one Tiptap note per paper, stored in Yjs, able to quote highlights; two computers editing the same note offline end with the same content after they sync. Core already names the note `paperNote(library, paperId)`, a top-level `XmlFragment` called `note:<paperId>` (decision 0009). The library document lives in Electron main (`LibraryHost`), and the renderer reaches main only through the preload.

Tiptap's collaboration extension needs a Y.XmlFragment in the renderer's own memory. Sending every keystroke through a custom IPC call that rebuilds ProseMirror steps in main would mean writing our own editor sync.

## Decision

- The renderer keeps a full copy of the library document: `window.kowhai.libraryDoc.state()` gives the whole state once, and `onUpdate` sends every later change from main (local writes and sync). `renderer/notes/mirror.ts` applies them.
- Tiptap edits the copy's `note:<paperId>` fragment directly. Each local update goes back with `libraryDoc.applyNoteEdit(update)`.
- Main applies it only if `isNoteOnlyEdit` (`apps/desktop/src/main/note-edits.ts`) finds that every inserted item and every deleted range belongs to a top-level type whose name starts with `note:`. It decodes the update and follows each item to its root through its parent, its origin or its right origin, looking in the update itself and in main's document. Anything it cannot place is refused. A refused edit is not applied; the renderer shows `notes-error`, drops its copy and loads it again from main.
- Papers, annotations and everything else are still written only through core in main. The renderer copy is read-only for them in practice, because main refuses those changes.
- Quoting a highlight inserts an `annotationQuote` node (blockquote) with the annotation's id and 0-based page; it shows "第 N 頁" (page + 1). The quote copies the highlighted text, so the note still reads well if the highlight is later removed.
- `KOWHAI_SAMPLE_LIBRARY=1` makes main add two sample papers with highlights to an empty library, for the end-to-end test and verify, until #2 import exists.

## New dependencies

All MIT: `@tiptap/core`, `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-collaboration` (3.35.2), `@tiptap/y-tiptap` (3.3.2), `y-protocols` (1.0.7), and through them prosemirror-*, `linkifyjs`, `orderedmap`, `rope-sequence`, `w3c-keyname`. `pnpm licenses list --prod` shows only MIT for the desktop app's production packages. There is still one `yjs` (13.6.33).

## Consequences

- Other screens can read the library in the renderer from the same copy without new IPC calls, as long as they write through core calls in main.
- The whole library goes to the renderer once per window. Fine for a personal library of a few thousand papers; if it grows too large, the copy can be limited to the note being edited.
- Undo comes from the collaboration extension (Yjs undo, Ctrl+Z / Ctrl+Shift+Z), which undoes only this window's own edits; StarterKit's history is turned off because the two do not mix.

## What was tested

- `note-edits.test.ts`: accepts typing, formatting, deleting and quote nodes in a note; refuses `addPaper`, `addAnnotation`, `removePaper`, the old test note, a mix of a note and papers, an update that cannot be placed and garbage bytes.
- `library-mirror.test.ts`, `renderer/notes/mirror.test.ts`, `notes-model.test.ts`.
- `apps/desktop/e2e/notes.spec.ts`: type, bold, quote a highlight, restart, all kept; the second paper has its own note.
- `pnpm verify --feature notes`: two profiles through a shared folder, both edit the same note offline, both end with both edits.
