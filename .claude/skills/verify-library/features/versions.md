# Versions and export

The versions screen (版本 at the bottom of the icon rail): a name box with "存成新的一版" and "匯出到資料夾…", a message line, and a 時間軸 of saved versions. Electron main saves an automatic version when the app starts and every 10 minutes if the library changed. Any version can be restored; main first saves the current library as 回復前的備份. Export writes `<folder>/kowhai-library` and commits it with git. Decision: [0014](../../../../docs/decisions/0014-versions-and-export.md).

## Sub-features

- `version-label` and `version-save` save a named version; an unchanged library gives back the newest version instead of a copy.
- `versions-list` holds one `version-item` per version, newest first, with `data-version` (its id) and `data-reason` (`auto`, `manual`, `before-restore`); `version-title` is its name.
- An automatic version saved while the screen is open (the one at start can land after the screen has loaded) shows up without reopening it: main sends `versions:changed` and the screen lists again.
- `version-restore` asks first; `version-restore-confirm` restores, `version-restore-cancel` closes the question.
- `export-folder` opens a folder dialog, or uses `KOWHAI_EXPORT_FOLDER` when set (tests only). It refuses a `kowhai-library` folder that holds files it did not write.
- `versions-message` says what happened ("已存成新的一版。", "已匯出 … 到 …", "已回到 … 的版本：新增 …、移除 …、更改 … 筆。"); `versions-error` shows a failure; `versions-empty` shows when there are no versions yet.

## How to get to it (user POV)

Open 版本 in the icon rail, type a name, press "存成新的一版". Press "匯出到資料夾…" and pick a folder. Press "回到這一版" on an older version and confirm.

## Driving it with Playwright Electron

`pnpm verify --feature versions`. The driver ignores the harness's app and starts its own profile with a temporary `KOWHAI_SYNC_FOLDER` and `KOWHAI_EXPORT_FOLDER`. Papers can't be added from the screen yet, so it puts them in the library through the sync folder: `apps/desktop/e2e/seed-library.ts` writes a device file through core (loaded with Vite's `ssrLoadModule`).

1. Seed one paper, press 立即同步, open 版本: an automatic version is listed.
2. Save "one paper"; export: `kowhai-library/kowhai-export.json` and `kowhai-library/.git` exist and the message names the folder.
3. Seed a second paper from another device and sync, then restore "one paper".

End state that proves it: the message says 移除 2 (the paper and its device's member), a 回復前的備份 version holds two papers, and the library holds one. Screenshots: `versions-saved.png`, `versions-exported.png`, `versions-confirm.png`, `versions-restored.png`.

## Gotchas

- The 全部論文 count in the 資料夾 column is still the shell's placeholder until the library screen shows real data, so it reads 0 here.
- Restoring does not touch the sync screen's 測試筆記; it is not part of core's collections.
