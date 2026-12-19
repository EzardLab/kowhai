# 0005 Sync the library through Google Drive, one file per device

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
- **Big library files use a resumable upload.** Google's documentation gives 5 MB as the most for a multipart or simple (`uploadType=media`) upload. A device file over 4 MiB (a large library with many notes and annotations) is created with a resumable `POST` and updated with a resumable `PATCH`, then one `PUT` with the bytes, the same way paper files are uploaded. Smaller files keep the single request. The fake Drive refuses multipart and simple uploads over 5 MiB with 413, so a regression fails `google-drive-store.test.ts`.
- **Token handling stays outside.** `GoogleDriveStore` takes `getAccessToken({ forceRefresh })`. On a 401 it asks once for a fresh token and retries. Sign-in and refresh live in Electron main.

## Background sync and lost files (phase 1 #7)

- `SyncScheduler` (`packages/sync/src/sync-scheduler.ts`) decides when to sync: once at start, 3 seconds after the last local edit (quick edits fold into one sync), and every 60 seconds otherwise. After a failure that can be retried it waits 5, 10, 20 seconds and so on up to 5 minutes; after one that cannot, 5 minutes. When Drive could not be reached at all (no HTTP answer, as when the Wi-Fi is off), the wait stops growing at 30 seconds: such a try costs no Drive request, and the computer has no reliable signal that the network is back, so this keeps the wait after reconnecting short. An edit does not cut a retry wait short; the network coming back does. An edit made during a sync gets its own sync 3 seconds after. Timers are injected, so the tests run on a manual clock.
- If this device's own file is gone from Drive (the person deleted it or the `Kowhai` folder), the next sync notices, writes the whole library to a new file and, for a deleted folder, makes a new folder. It checks with one extra request (`get` by id) before doing so, because Drive can list a new file late, and a second file for the same device would be wrong. An upload answered with 404 is retried the same way.
- Conflicts in the real library are tested in `library-conflicts.test.ts` with core's write functions on the fake Drive: both computers adding the owner, papers and annotations added offline on both, different fields of one annotation (both kept), the same field (one value, the same on both), a paper removed while the other computer annotates it, one claim verified on one computer and rejected on the other (one review, the same on both), paper file details set on both, and a new computer after a device file was deleted.
- In the app, `LibraryHost` (`apps/desktop/src/main/library-host.ts`) runs one scheduler for the current store, so signing in, signing out or changing the test folder starts it again. Main pushes a sync overview to windows on `sync:changed` (`window.kowhai.sync.onChanged`): the status, whether automatic sync is on, the last successful sync and the next planned one, and failures in a row. Automatic sync is on unless the person turns it off; the choice is kept in the `auto-sync` file in the app's data folder and changed through `window.kowhai.sync.setAutoSync`. With it off, sync runs only on "Sync now". Waking the computer from sleep counts as the network coming back.
- Quitting sends a library edit that has not synced yet. When automatic sync is on and the library has changed since the last upload, quitting runs one more library sync and waits for it at most 5 seconds before the app closes, so an edit made just before quitting (or during a retry wait) reaches the other computer without waiting for the next launch. Paper files are not sent on quit; they go on the next sync.
- For tests only, `KOWHAI_SYNC_INTERVAL_MS` shortens the 60 second interval when `KOWHAI_SYNC_FOLDER` is set; the Drive build ignores it.

## Paper files (phase 1 #7)

PDFs move separately from the library document, named by the sha256 of their bytes. A paper already records `sha256` in core; that hash is the file's name everywhere.

| Part | Where |
|---|---|
| Local copies (`LocalPaperFiles`): `<sha256>.pdf` in one folder, written once through a temporary file | `packages/sync/src/local-paper-files.ts` |
| Remote interface (`RemotePaperFiles`: list, read, create) | `packages/sync/src/paper-files.ts` |
| Drive: `GoogleDriveStore.listPaperFiles`, `readPaperFile`, `createPaperFile` | `packages/sync/src/google-drive-store.ts` |
| Engine (`PaperFileSync`, `paperFileHashes(library)`) | `packages/sync/src/paper-file-sync.ts` |

- **The hash is the name and the check.** A file's bytes must hash to its name before it is uploaded and after it is downloaded. A Drive copy that does not match is never saved and is not downloaded again until its Drive version changes; a local copy that does not match (changed by another program) is not uploaded. Both are reported as `damaged`.
- **Only the files the library asks for.** Each sync takes the hashes of the papers in the library. A file this computer has and Drive does not is uploaded; a file Drive has and this computer does not is downloaded; a file on neither is reported as `missing`. A file whose paper was removed stays where it is and is not uploaded. Nothing is ever deleted, locally or in Drive.
- **Its own Drive key.** Paper files carry `appProperties` `kowhaiPaperFile = <libraryId>` and `kowhaiSha256 = <hash>`, not `kowhaiLibrary`, so the device file list stays one short request and `LibrarySync` never sees a PDF. They go in the same `Kowhai` folder, as `<sha256>.pdf` with type `application/pdf`.
- **Resumable upload.** Drive's multipart upload stops at 5 MB and papers are often bigger, so a paper file is uploaded in two requests: one with the metadata that returns an upload address, then one `PUT` with the bytes. The upload address must be on the Drive API's own site.
- **Requests.** Nothing to do: 0 requests when no paper has a file, otherwise 1 list. Each upload adds 2, each download 1. A file this computer uploaded is not uploaded again while Drive still lists it late. Two computers uploading the same new file at once leave two identical copies; either one serves.
- **Errors are values,** as in `LibrarySync`. When Drive answers a request for one file with an error (a full Drive, a refused or broken file), that file is listed in `failedFiles` and the sync goes on with the other files, so one bad PDF does not hold back the rest; the sync still ends with `ok: false`, the first error's status, and a retry if any of the errors can be retried. When Drive cannot be reached at all, or the sign-in is refused (401), the sync stops at once. Files already uploaded or downloaded in that sync stay done. Overlapping syncs run one after another.
- `LocalPaperFiles` also implements `RemotePaperFiles`, so a shared test folder (`KOWHAI_SYNC_FOLDER`) can stand in for Drive the same way `LocalFolderStore` does.

In the app (`LibraryHost`): the app keeps its copies in `papers/` in the user data folder (`host.paperFiles`). `host.savePaperFile(bytes)` writes one there and, if it is new, asks for a sync; `host.readPaperFile(sha256)` reads one back. Each scheduled or "Sync now" sync runs the library sync and then, when it succeeded, the paper file sync, so a new computer first learns which papers exist and then fetches their files. A paper file failure does not make the sync count as failed: the library part has synced, so the status stays "ok", the scheduler keeps its normal pace (library edits still go out within seconds), and the next scheduled sync tries the paper files again. The status carries a paper summary (uploaded, downloaded, not uploaded yet, damaged, failed, and the problem) so the sync screen can say that the library synced but some PDFs did not. The sync message adds "Paper files: N uploaded, M downloaded". Signed in to Google, paper files go to the same Drive store; with `KOWHAI_SYNC_FOLDER`, to its `papers` subfolder (which `LocalFolderStore` skips, as it lists files only). The reader sends the PDF's bytes with `reader.openPaper`; main checks them against the hash, refuses a mismatch, and saves them with `savePaperFile` before it finds or adds the paper, so every PDF opened in the reader syncs. Not yet: PDF import handing its files to `savePaperFile`, and opening a paper from the library with `readPaperFile` (for a paper first opened on another computer).

Real Drive is untested: that `drive.file` lets the other computer read the PDFs, and the resumable upload against Google itself.

Tested (`paper-file-sync.test.ts`, fake Drive): upload on one computer and download on the other with request counts; a 6 MB file with bytes that look like a multipart boundary; a missing file; a damaged Drive copy (not saved, not downloaded twice); a damaged local copy (not uploaded); a failed `PUT` retried on the next sync; Drive listing the new file two lists late (one copy); overlapping syncs; a removed paper; paper files kept out of the device file list; two libraries kept apart; an upload address on another site refused; a shared folder instead of Drive. In `library-host.test.ts`: two app profiles share a PDF through a test folder; a failing paper store fails the sync after the library synced; no paper store, no paper sync. In `google-account.test.ts`: after sign-in a paper file goes to the fake Drive. Removing the late-listing guard or the download hash check on purpose fails a test.

## Folders a person can read (2026-12-17)

Ezard opened Drive and could not tell which PDF was which paper. After each good library sync the app now puts the files in place:

```
Kowhai/
  papers/shih2024digital/shih2024digital.pdf
  _sync/device-<deviceId>.kowhai
```

| Part | Where |
|---|---|
| Deciding and doing the moves (`DriveFolders`) | `packages/sync/src/drive-folders.ts` |
| Drive requests (`GoogleDriveStore.arrange`) | `packages/sync/src/google-drive-store.ts` |
| Names: the citation keys of the export ([export-format.md](../export-format.md)), from `citationKeys` in `packages/versions` | `paperPlaces` in `apps/desktop/src/main/library-host.ts` |

- **The `.kowhai` files stay binary.** They hold the Yjs state that lets two computers merge offline edits. Plain files in their place would lose one side.
- **Arranging is a step after sync, not part of it.** Files are still uploaded to `Kowhai/` and found by `appProperties`, so a name or a place never decides what syncs, and versions up to 0.1.1 still read everything. A failure here never makes a sync fail; the next sync tries again.
- **Files already in Drive are moved and renamed, not uploaded again.** Each change is one metadata `PATCH`.
- **Kowhai records the name it gave** in `appProperties` (`kowhaiPlacedAs`). When it matches the paper's name now, there is nothing to do, so a sync with everything in place makes no extra request. A name or a place the person chose in Drive is kept, also when the paper's key changes later.
- **At most 40 files per sync**, because library edits wait while files are moved. The rest go in the next syncs, a minute apart.
- **The PDF itself is in one folder per paper, not one per collection**, because a paper can be in several collections and a Drive file has one parent. The collections are shown with shortcuts (next section). Two papers with the same PDF share the first paper's folder.
- **Nothing is deleted.** A PDF whose paper was removed stays where it is. Two computers making the same folder at the same moment can leave an empty one.
- A folder just made is used before Drive lists it only after a `get` says it is not in the trash, so a PDF is never moved into a deleted folder.
- A shared test folder (`KOWHAI_SYNC_FOLDER`) keeps its flat layout.

Requests: each PDF 1, plus 1 for a new paper folder; a sync with something to move adds 1 list, and one `get` per folder Drive does not list yet. Readable notes, annotations and `library.bib` in Drive are not part of this.

Tested on the fake Drive (`drive-folders.test.ts`, `drive-folders.property.test.ts`, `google-account.test.ts`). Not yet on real Drive: moving and renaming with the `drive.file` scope.

## The library's folders in Drive (2026-12-18)

Ezard found that Drive did not show the library's folders (資料夾). Of three ways (shortcuts, moving the PDFs into the folders, leaving it), Ezard chose shortcuts: a paper in several folders shows in each, and no PDF moves when a folder changes.

```
Kowhai/
  papers/shih2024digital/shih2024digital.pdf
  collections/Thermal hydraulics/Thermal striping/shih2024digital.pdf   (shortcut to the PDF)
```

| Part | Where |
|---|---|
| Deciding and making the folders and shortcuts (`DriveCollections`) | `packages/sync/src/drive-collections.ts` |
| Reading the library's folders (`collectionPlaces`) | `apps/desktop/src/main/library-host.ts` |

- **One way: library to Drive.** Adding, moving or deleting a shortcut in Drive does not change the library. A shortcut or folder deleted in Drive comes back the next time Kowhai looks, which is after a folder change or a restart.
- **A shortcut goes to the Drive trash when its paper leaves the folder.** Only shortcuts Kowhai made are trashed, never a PDF.
- **The Drive folder of a deleted collection stays, without its shortcuts.** With `drive.file` Kowhai cannot see files the person put in it, so it cannot know the folder is empty.
- A folder or shortcut the person renamed keeps that name. One the person moved out of `collections` stays there; one moved to another of Kowhai's collection folders is put back.
- Only papers whose PDF is in Drive get a shortcut. Papers in no collection are only in `papers/`.
- Found by `appProperties` `kowhaiCollectionItem = <libraryId>`, which earlier versions do not list. Drive limits a property to 124 bytes, so the name Kowhai gave is kept as a hash: a Chinese folder name would not fit.
- The limit of 40 changes per sync is shared with the PDFs, which go first.
- Two computers making the same shortcut at once leave one after the next look; the same folder made twice can leave an empty one.

Requests: 1 list when the app starts and whenever the folders or their papers change, then 1 per folder or shortcut made, renamed, moved or trashed. Nothing when they did not change.

Tested on the fake Drive (`drive-collections.test.ts`, `drive-collections.property.test.ts`, `google-account.test.ts`). Not yet on real Drive: making and trashing shortcuts with the `drive.file` scope.

## What the person sees (sync status)

`SyncStatus` (shared bridge) carries `problem` for a failed sync and `papers` for the paper files of the last good one. `syncProblemOf` in `packages/sync/src/sync-problem.ts` sorts a failure into `offline` (no answer from Drive), `sign-in` (401 or a refused sign-in), `drive-full` (403 storage quota), `rate-limited` (429 or a 403 rate limit), `server` (5xx) or `other`; a test folder is never called offline. The sync screen and the top bar say these in Traditional Chinese (`renderer/sync/sync-status.ts`): for example 「連不上 Google Drive，請檢查網路，稍後會自動再試」, 「已同步，收到 2 個 PDF」, or 「已同步，有 2 個 PDF 沒有同步：Google Drive 空間已滿…」. Main's English detail stays in `message` and shows as the tooltip of the status, and in full only for `other`.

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
- Sign-in with a real Google account, and Drive sync between two real computers: Ezard's steps are in "Trying it with a real Google account" below.

## Running sync in the app

- Electron main owns the library. `LibraryHost` keeps one Yjs document in the user data folder as `library.kowhai` (the same 4-byte header and full state as a device file), saves half a second after an edit and again on quit, and keeps a random device id in `device-id`. An unreadable library file is moved aside, not overwritten.
- The renderer reaches it only through the preload: `window.kowhai.library` gets and sets a test note, syncs now, reads the status and hears about notes changed by a sync. Edits are sent as the smallest changed span, through `replaceText` in `packages/core`, so two devices editing different parts of the same note keep both edits.
- Until sign-in exists, `KOWHAI_SYNC_FOLDER` points main at a folder through `LocalFolderStore`, which is how the e2e test and `pnpm verify --feature sync-folder` run two profiles against one library. Without it, sync is off. Main also syncs every 60 seconds while sync is on.
- Tested: two app profiles with their own user data folders edit the same note while pointed at different folders (offline), restart, sync through the shared folder and both end with both edits; the note survives a restart; a failed sync keeps the note and shows the error.

## Google sign-in

- Desktop loopback flow with PKCE (S256): main listens on `127.0.0.1` on a free port, opens Google's consent page in the system browser, and takes back only a callback that carries the `state` it sent. Anything else on that port gets a 404. Sign-in gives up after five minutes or when cancelled.
- Kowhai asks only for `drive.file`. If Google grants anything else, or does not grant `drive.file`, Kowhai revokes the grant and keeps nothing.
- The refresh token is the only thing kept, sealed with Electron `safeStorage` (Keychain on macOS, DPAPI on Windows, the desktop keyring on Linux) in `google-sign-in.bin` in the user data folder. Where the system cannot seal it (Linux with no keyring, where Electron falls back to `basic_text`), Kowhai keeps it in memory only and says the user will sign in again next start. Access tokens stay in memory and are refreshed a minute before they expire; one refresh serves overlapping callers.
- Signing out revokes the refresh token at Google, deletes the file and turns sync off. If Google answers `invalid_grant` during a sync (the user removed Kowhai in their Google Account, or the token expired), Kowhai signs out by itself and shows why.
- The client id and secret come from the GitHub Actions secrets `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`, put into the main bundle at build time. They are never in the repo. A built app does contain them: Google treats a desktop client's secret as not confidential, and PKCE is what protects the code. CI checks only that both are set and shaped right, never prints them.
- Every device syncs the library `default` in a Drive folder named `Kowhai`. One library per Google account for now.
- `GoogleDriveStore.account()` reads the signed-in account (Drive `about`, which `drive.file` allows). Its permission id ties a library to the first account that synced it, so signing in with another account later cannot mix two libraries (`checkAccountBinding`). The desktop app keeps the bound account in `google-account.json` in the user data folder. Signing in with another account is refused and its token revoked; signing out keeps the binding. A library signed in before binding existed is bound to its account on the next start. A damaged binding file stops sign-in rather than binding a new account over it. Moving a library to another Google account is not supported yet.
- Main opens only a URL that starts with Google's authorize address or with `https://drive.google.com/drive/folders/` (the "打開 Google Drive" button). `KOWHAI_SYNC_FOLDER` still wins over Google, for tests.
- Tested in CI: the whole sign-in against a local fake of Google's consent redirect and token endpoint (PKCE verifier matches the challenge, wrong `state` ignored, refusal, timeout, cancel, browser that will not open, extra scopes refused and revoked, missing refresh token, error bodies not echoed), token refresh and revoke, sealed storage, and sign-in through to a sync on the fake Drive, sign-out, and the automatic sign-out on `invalid_grant`.

## Trying it with a real Google account

Only Ezard can do this, on his own computers.

The full two-computer checklist, in Traditional Chinese, is in [`docs/sync-two-computer-test.zh-TW.md`](../sync-two-computer-test.zh-TW.md). The short steps below still work.

1. Build with the client on the computer: set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in the shell (copied from the Google Cloud console, not from the repo), then `pnpm install && pnpm build && pnpm --filter @kowhai/desktop exec electron .`.
2. Press "Sign in with Google", pick the account added as a test user on the consent screen, and allow access. The browser tab says it can be closed; the app shows "Sign out of Google".
3. Type in the test note and press "Sync now". In Google Drive, a folder named `Kowhai` holds one `device-….kowhai` file.
4. Do the same on the second computer (or a second profile: add `--user-data-dir=<another folder>` to the start command). Press "Sync now" on both: both show the same note.
5. Offline test: turn off the network on both, edit different parts of the note on each, turn the network back on, press "Sync now" on each, then once more on the first. Both should show both edits.
6. Press "Sign out of Google" on one: the app turns sync off, and Kowhai disappears from the Google Account's third-party access list.

Results go below, with the date and the systems used.
