# Sync progress

The sync page says how far a sync has got: how many PDFs have uploaded out of how many, and how many files are still waiting to be put in their Drive folders.

## Sub-features

- While PDFs upload, `sync-status` reads "同步中，上傳 x／共 y 個 PDF" and the top bar status reads "上傳 x/y". The count goes up as each upload finishes, whether it worked or Drive refused that one file.
- After a Drive sync, if some files are not in their folders yet (at most 40 are moved per sync), the status adds "還有 z 個檔案等著放進 Drive 資料夾，下次同步會接著放".
- Nothing is saved between runs. Each sync compares the library with Drive and does what is left, so closing the app midway loses nothing.

## How to get to it (user POV)

Open or import several PDFs, then 同步 → 立即同步, and watch the status line.

## Driving it with Playwright Electron

`pnpm verify --feature sync-progress`. The driver uses a temporary sync folder:

1. Turns automatic sync off through `window.kowhai.sync.setAutoSync(false)` and waits until no sync is running, so the sync that starts 3 seconds after an edit can't upload the PDFs before the driver is watching.
1. Makes two copies of `sample-paper.pdf` and `eight-page-paper.pdf` padded to about 96 MB each, so each upload takes long enough to be seen, and opens both in the reader, so both are kept in the profile's `papers` folder.
2. On the sync screen, listens to `window.kowhai.sync.onChanged` and watches the text of `sync-status`, then clicks `sync-now`.
3. Checks that main reported 0/2, 1/2, 2/2, that the page showed "同步中，上傳 x／共 2 個 PDF" at some point, and that it ends on "已同步，上傳 2 個 PDF" with both PDFs in the sync folder. Screenshots `sync-progress-uploading` (taken while the status shows 上傳) and `sync-progress-done`.

The "等著放進 Drive 資料夾" line needs Google Drive, so it is covered by `library-host.test.ts` and `sync-status.test.ts`, not by this driver.

## Gotchas

- A local sync folder copies small PDFs faster than React draws, so with small files the screen jumps straight from 同步中 to 已同步. The driver pads the PDFs for that reason and also records every change of the status text.
