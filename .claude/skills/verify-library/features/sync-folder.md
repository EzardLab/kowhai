# Sync the library through a shared folder

The sync screen (同步 at the bottom of the side bar, or the sync status in the top bar): a status card with "立即同步" and a "測試筆記" box. When the app starts with `KOWHAI_SYNC_FOLDER` set, Electron main syncs the library through that folder. Two profiles pointed at the same folder share one library. This is the stand-in for Google Drive until sign-in is wired.

## Sub-features

- `test-note` holds the note from the library in main; typing sends the changed span to main, which saves it in the user data folder.
- `sync-now` runs one sync; `sync-status` shows the result and carries `data-state` (`never`, `syncing`, `ok`, `failed`).
- Without `KOWHAI_SYNC_FOLDER`, `sync-status` and the top bar's `app-sync-status` read "同步已關閉" and `sync-now` is disabled.
- `sync-status` shows main's own message after a sync ("Synced. ..."); the other states are worded in the renderer (`apps/desktop/src/renderer/sync/sync-status.ts`).
- A note changed by a sync arrives in the box without a reload.

## How to get to it (user POV)

Start Kowhai with `KOWHAI_SYNC_FOLDER` pointing at a folder, open 同步, type in the box, press "立即同步". Start a second profile (`--user-data-dir`) with the same folder, open 同步 and press "立即同步": the note appears.

## Driving it with Playwright Electron

`pnpm verify --feature sync-folder`. The driver makes its own temporary shared folder, offline folder and two user data folders, and starts the app several times, clicking `nav-sync` after each start:

1. A types "shared note" and syncs; B starts and syncs and must show it.
2. Offline: A and B each start against a different empty folder, edit the note ("A: shared note", "shared note :B") and quit.
3. A restarts against the shared folder and must still show its own edit, then syncs. B starts and syncs, then A syncs again.

End state that proves it: both profiles show "A: shared note :B", the status starts with "Synced.", and the two screenshots show the same note.

## Gotchas

- The driver ignores the app started by the harness and launches its own profiles, so the harness's isolated user data check says nothing about this feature.
- Main saves half a second after an edit and again on quit. Closing with Playwright's `app.close()` goes through `before-quit`, so the save happens.
- With `KOWHAI_SYNC_FOLDER` set, the Google sign-in row is hidden. Google sign-in itself has no verify driver: it needs a real account and a browser, so it is checked by unit tests and by the manual steps in `docs/decisions/0005-drive-sync.md`.
