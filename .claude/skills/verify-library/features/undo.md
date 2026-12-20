# Undo and redo

Ctrl+Z (⌘Z on macOS) takes back the person's last change to the library; Ctrl+Shift+Z (⌘⇧Z), or Ctrl+Y on Windows and Linux, does it again. A toast at the bottom says what happened with a 復原 or 重做 button, and the 編輯 menu names the step. Agent writes, edits synced from other devices and restores are never undone. Decision [0030](../../../../docs/decisions/0030-undo.md).

## Sub-features

- After an undoable change, the toast (`toast`, inside `toast-region`, `role="status"`) says `已<step>` (for example 已刪除註記, 已確認論點, 已匯入 20 篇論文) with `toast-undo`. After an undo it says `已復原：<step>` with `toast-redo`; after a redo `已重做：<step>` with `toast-undo`. It goes after eight seconds, stays while hovered or focused, and `toast-close` or Esc (anywhere, unless a menu took it) closes it.
- Keys work on every screen and while the PDF has focus, but not in a text field, the note editor, the reader's own comment boxes or the terminal: there the field's own undo applies.
- The app menu 編輯 has `library-undo` (復原「<step>」) and `library-redo` (重做「<step>」), greyed out when there is nothing; below them 復原輸入 and 重做輸入 for text fields.
- Undoing a confirm, edit or reject of a claim, summary, comparison answer, found paper or folder suggestion puts it back to 待確認.
- An import (an export file, identifiers, or one drop of PDFs with its folder) is one step, offered for ten seconds after it finishes.
- The toast's 復原 / 重做 acts only on its own step; when that step is no longer next it says 「「step」已無法復原」.
- Confirming a paper the AI found (加入找到的論文) is undone only while nothing was added to the paper; after that Ctrl+Z skips it and the toast names what was skipped.
- Undoing 加上 PDF within ten seconds also removes the newly saved file once it cannot be redone; later, only the PDF is taken off the paper.
- Undoing or redoing a change to annotations reloads the open paper's marks in the reader, keeping its place.

## How to get to it (user POV)

Delete a highlight in the reader's 標註 list, or confirm a claim in 任務, then press Ctrl+Z or the toast's 復原.

## Driving it with Playwright Electron

`pnpm verify --feature undo`. The driver opens `sample-paper.pdf`, highlights a line, deletes it, checks the toast and the 編輯 menu, presses Ctrl+Z and checks the highlight is back in the list and in the PDF, presses Ctrl+Shift+Z and checks it is gone. Then it opens `e2e/fixtures/review-library.kowhai`, confirms a claim, presses 復原 in the toast, checks the claim waits again and the menu offers 重做「確認論點」, confirms it again, types in another claim's reject reason and presses Ctrl+Z there.

End state that proves it: eight passing checks and the screenshots `undo-deleted-toast`, `undo-annotation-back`, `undo-confirm-toast` and `undo-claim-waiting`.

## Gotchas

- Read the menu from main: `app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("library-undo")?.label)`. The menu is rebuilt each time the undo state changes.
- The menu items show Ctrl+Z without taking it (`registerAccelerator: false`); the window's key handler and the reader bridge run undo, so a text field keeps its own.
- The ten seconds of an import are real time: the e2e spec waits for `library-undo` to grey out rather than sleeping.
