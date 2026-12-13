# Sync the library through a shared folder

A "Test note" box under the header, with a "Sync now" button and a status line. When the app starts with `KOWHAI_SYNC_FOLDER` set, Electron main syncs the library through that folder. Two profiles pointed at the same folder share one library. This is the stand-in for Google Drive until sign-in is wired.

## Sub-features

- `test-note` holds the note from the library in main; typing sends the changed span to main, which saves it in the user data folder.
- `sync-now` runs one sync; `sync-status` shows the result and carries `data-state` (`never`, `syncing`, `ok`, `failed`).
- Without `KOWHAI_SYNC_FOLDER`, `sync-status` reads "Sync is off" and `sync-now` is disabled.
- A note changed by a sync arrives in the box without a reload.

## How to get to it (user POV)

Start Kowhai with `KOWHAI_SYNC_FOLDER` pointing at a folder, type in the box, press "Sync now". Start a second profile (`--user-data-dir`) with the same folder and press "Sync now": the note appears.

## Driving it with Playwright Electron

`pnpm verify --feature sync-folder`. The driver makes its own temporary shared folder, offline folder and two user data folders, and starts the app several times:

1. A types "shared note" and syncs; B starts and syncs and must show it.
2. Offline: A and B each start against a different empty folder, edit the note ("A: shared note", "shared note :B") and quit.
3. A restarts against the shared folder and must still show its own edit, then syncs. B starts and syncs, then A syncs again.

End state that proves it: both profiles show "A: shared note :B", the status starts with "Synced.", and the two screenshots show the same note.

## Gotchas

- The driver ignores the app started by the harness and launches its own profiles, so the harness's isolated user data check says nothing about this feature.
- Main saves half a second after an edit and again on quit. Closing with Playwright's `app.close()` goes through `before-quit`, so the save happens.
- With `KOWHAI_SYNC_FOLDER` set, the Google sign-in row is hidden. Google sign-in itself has no verify driver: it needs a real account and a browser, so it is checked by unit tests and by the manual steps in `docs/decisions/0004-drive-sync.md`.
