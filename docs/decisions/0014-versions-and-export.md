# 0014 Versions and export on the desktop

Date: 2026-12-16. Phase 1 #6, desktop pull request (after #42 export format and #50 version history).

## Decision

A 版本 screen at the bottom of the side bar (`apps/desktop/src/renderer/versions/`, registered as a view) lists every saved version of the library, newest first, with its name, when it was saved and its counts (papers, annotations, confirmed claims, notes).

| Action | What happens | Where |
|---|---|---|
| Automatic version | Electron main saves one when the app starts and every 10 minutes, only if the library changed since the last version. The newest 100 automatic versions are kept; named versions and backups are never pruned | `main/versions-ipc.ts`, `VersionHistory` in `packages/versions` |
| 存成新的一版 | Saves a version with an optional name (up to 200 characters). Saving an unchanged library returns the newest version instead of a copy | `VersionsService.save` |
| 回到這一版 | Asks first ("回到這一版？現在的書庫會先存成備份。" with 回到這一版 and 取消). Main saves the current library as 回復前的備份, then calls core's `restoreLibrary`, which writes the difference as ordinary Yjs changes, so the restore syncs to other devices like any edit | `VersionsService.restore` |
| 匯出到資料夾… | Picks a folder, writes `<folder>/kowhai-library` in the format of [export-format.md](../export-format.md), runs `checkExportFolder`, and commits the folder with isomorphic-git when something changed | `VersionsService.exportTo` |

The renderer talks to main only through `window.kowhai.versions` (`list`, `save`, `restore`, `exportFolder`), with every answer checked by the guards in `shared/versions.ts`.

## Why

- **Versions are Yjs snapshots kept beside the library, not git history of the export.** A snapshot holds everything core holds, including pending AI items and member colours, which the export leaves out on purpose. The export's git log is for people who read the folder with their own tools.
- **Restore goes through core.** Replacing the Y.Doc would break sync with other devices; `restoreLibrary` (#40) writes the difference as normal changes.
- **A backup before every restore.** A restore removes work. The backup makes it one click to undo, and it is a version like any other.
- **Export refuses a `kowhai-library` folder that holds other files.** It only writes into an empty folder or one it wrote before (it has `kowhai-export.json`), so it cannot overwrite someone's files.
- **`KOWHAI_EXPORT_FOLDER`** skips the folder dialog, for e2e tests and the verify driver only, like `KOWHAI_SYNC_FOLDER`.

## Tests and evidence

- `apps/desktop/src/main/versions-service.test.ts`: save with a name, skip an unchanged automatic version, restore with a backup, refuse a missing version, export twice commits once, refuse a foreign folder.
- `apps/desktop/e2e/versions.spec.ts` and `pnpm verify --feature versions`: papers arrive through a test sync folder (`e2e/seed-library.ts` writes a device file through core), then save, export, add a second paper, restore, check the backup holds two papers and the library one.

## Open

- A real exported folder spot check by Ezard (open it in a file manager and a Git client).
- Restoring a single paper or note, and comparing two versions, are not in v1.
