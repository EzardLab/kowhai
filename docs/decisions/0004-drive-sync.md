# 0004 Sync the library through Google Drive, one file per device

Date: 2026-12-13. Phase 0.5, sync engine part. Google sign-in and the Electron main wiring come in later pull requests and will be added here.

## Decision

The library is a Yjs document. Each device keeps one file in Google Drive, `device-<deviceId>.kowhai`, and is the only writer of that file. A sync lists every device file of the library, downloads the ones whose Drive `version` changed since this device last saw them, merges them into the local document, and uploads its own file only when the person changed something on this device since the last upload.

| Part | Where |
|---|---|
| Sync engine (`LibrarySync`) | `packages/sync/src/library-sync.ts` |
| Store interface (`RemoteStore`: list, read, create, update) | `packages/sync/src/remote-store.ts` |
| Google Drive REST v3 store (`GoogleDriveStore`) | `packages/sync/src/google-drive-store.ts`, responses checked with zod in `boundaries/drive-responses.ts` |
| Local folder store (`LocalFolderStore`) | `packages/sync/src/local-folder-store.ts` |
| Fake Drive for tests (HTTP level) | `packages/sync/src/testing/fake-drive.ts`, exported as `@kowhai/sync/testing` |

## Why each choice

- **One file per device, one writer per file.** Two devices never write the same Drive file, so Drive never has to choose between two uploads and nothing is overwritten. Conflicts are resolved by merging the Yjs documents, which gives the same result whatever order the files are merged in.
- **The file holds the whole merged state, not a log.** `Y.encodeStateAsUpdate` writes the document as it stands, with deleted text garbage-collected. This is the compaction step of the plan, done on every upload: 200 rounds of typing and deleting 10 characters, then 5 kept characters, upload as fewer than 200 bytes. Every device file is a full copy, so losing one file loses nothing the other devices have seen.
- **Upload only after a local edit.** The engine listens to the document and marks it changed on any update that did not come from sync itself. A delete-only edit counts (a Yjs state vector does not change on deletes, so comparing state vectors would miss it). If an upload fails, the mark stays and the next sync uploads again. An edit made while an upload is running is uploaded on the next sync.
- **Files are found by `appProperties`, not by folder.** New files go in a `Kowhai` folder in My Drive so the person can see them, but sync lists files with `appProperties has { key = 'kowhaiLibrary' and value = '<libraryId>' }`. If two devices create the folder at the same moment, their files still find each other.
- **Scope `drive.file` only.** The app sees only files it created. Ezard's OAuth consent screen is set up with this scope. The plan also named `drive.appdata` (hidden app folder); it is not used, so the files stay visible and the consent screen needs one scope.
- **Files start with a 4-byte header `KWY1`.** A file without it is skipped as not a Kowhai file; a file whose update Yjs cannot read is skipped too. Either is skipped once per Drive version, so a damaged file does not cost a download on every sync.
- **Errors are values.** `sync()` never rejects. A failure returns `ok: false` with the HTTP status and whether a retry can help (429, 5xx, 403 rate limits and lost connections are retryable; a token Google still rejects after one refresh is not). Overlapping `sync()` calls run one after another.
- **Token handling stays outside.** `GoogleDriveStore` takes `getAccessToken({ forceRefresh })`. On a 401 it asks once for a fresh token and retries. Sign-in and refresh live in Electron main.

## Drive requests per sync

Measured against the fake Drive, which answers the same REST routes Drive does:

| Sync | Requests |
|---|---|
| First upload on a new Drive | 4: list device files, find folder, create folder, upload |
| Nothing changed anywhere | 1: list |
| Another device changed something | 1 list + 1 download per changed device file |
| This device changed something | 1 list + 1 upload (create the first time, then update) |

A list returns up to 1,000 files per page, so a personal library with a handful of devices is one list request.

## What was tested

- `pnpm test` on Linux, macOS and Windows:
  - Property test, 1,000 random runs: 2 or 3 devices; random inserts, deletes and map edits; syncs one at a time and two at once; Drive answering 429, 500 or 503; going offline; Drive listing new files late (0 to 2 lists) and returning two files per page. After everyone syncs, every device holds the same note and tags as a document built from every edit made, and each device has exactly one file. Breaking the change mark on purpose makes it fail within three runs.
  - Scenario tests: two devices edit the same note offline, come back online and agree; request counts above; a failed upload is sent on the next sync; an edit during an upload; a delete-only edit; a damaged file; a reinstall with the same device id picks up its own old file; overlapping syncs; compaction size.
  - `GoogleDriveStore`: folder created once and reused across devices, libraries kept apart, paging, binary content with bytes that look like a multipart boundary, one token refresh after 401, retryable and non-retryable errors, unexpected response shapes, folder names and library ids that would break the query are refused.
  - `LocalFolderStore`: two app profiles share a library through one folder; versions change only when content changes; temporary files are skipped; names that leave the folder are refused.

## Not yet tested

- Real Google Drive. Unchecked: that `drive.file` lets the same OAuth client see files it created on another computer (Google's documentation says access is per app; to be confirmed with two real computers), that `appProperties` queries behave like the fake, and Drive's request quotas.
- Sign-in, token storage and Drive sync from the app: next pull request.

## Running sync in the app

- Electron main owns the library. `LibraryHost` keeps one Yjs document in the user data folder as `library.kowhai` (the same 4-byte header and full state as a device file), saves half a second after an edit and again on quit, and keeps a random device id in `device-id`. An unreadable library file is moved aside, not overwritten.
- The renderer reaches it only through the preload: `window.kowhai.library` gets and sets a test note, syncs now, reads the status and hears about notes changed by a sync. Edits are sent as the smallest changed span, through `replaceText` in `packages/core`, so two devices editing different parts of the same note keep both edits.
- Until sign-in exists, `KOWHAI_SYNC_FOLDER` points main at a folder through `LocalFolderStore`, which is how the e2e test and `pnpm verify --feature sync-folder` run two profiles against one library. Without it, sync is off. Main also syncs every 60 seconds while sync is on.
- Tested: two app profiles with their own user data folders edit the same note while pointed at different folders (offline), restart, sync through the shared folder and both end with both edits; the note survives a restart; a failed sync keeps the note and shows the error.
