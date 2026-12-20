# Sync the library through the Kowhai cloud (development only)

The same sync screen as [sync-folder](sync-folder.md), but Electron main syncs the library and its PDFs through the Kowhai cloud Worker (`apps/sync-worker/worker`) instead of a folder or Google Drive. It is a prototype for developers: it turns on only when the app starts with `KOWHAI_SYNC_URL` and `KOWHAI_SYNC_TOKEN` set, and `KOWHAI_SYNC_LIBRARY` picks the library (default `personal`). One `CloudflareStore` from `packages/sync` carries both the device files and the PDFs (`apps/desktop/src/main/sync-remote.ts`).

## Sub-features

- `sync-remote` says where the library syncs to: "同步到 Kowhai 雲端（開發測試用）" (or Google Drive, or the test folder); `sync-status` carries `data-mode="cloud"`.
- The Google sign-in row (`google-account`) is hidden while the cloud is used.
- A PDF opened on one profile is uploaded to the cloud and lands as `papers/<sha256>.pdf` in the other profile's user data folder after its sync.
- A wrong token (the cloud answers 401) reads "Kowhai 雲端不接受這個同步金鑰，請檢查 KOWHAI_SYNC_TOKEN", `data-problem="cloud-token"`, and the top bar says "金鑰無效". It never asks for a Google sign-in.
- A full cloud (507: storage or this month's writes used up) reads "Kowhai 雲端已滿（空間或這個月的寫入次數用完了），稍後會自動再試", `data-problem="cloud-full"` (unit tests and `apps/desktop/src/main/cloud-sync.test.ts`; the driver does not fill a cloud).
- The app refuses to start when `KOWHAI_SYNC_FOLDER` and the cloud variables are both set, when the address is not https (http is allowed only for localhost and 127.0.0.1), or when the token is shorter than 16 characters. The message never repeats the token.

## How to get to it (user POV)

Run a local cloud with `node apps/sync-worker/src/local-cloud-server.mjs` (Miniflare, no Cloudflare account; it prints the address and its test token). Start Kowhai with `KOWHAI_SYNC_URL=<address> KOWHAI_SYNC_TOKEN=<token>`, open 同步, type in the box, press "立即同步". Start a second profile (`--user-data-dir`) with the same variables and press "立即同步": the note appears.

## Driving it with Playwright Electron

`pnpm verify --feature sync-cloud`. The driver starts the local cloud as a child process (`@kowhai/sync-worker/local-cloud-server`), then two profiles with their own temporary user data folders (interval 1 second):

1. A checks the remote line and that the Google row is hidden, opens `e2e/fixtures/sample-paper.pdf`, types "typed on A" and syncs.
2. B starts and syncs: it must show A's note and hold the same PDF bytes.
3. B types again and A must show it without pressing sync.
4. A third profile with a wrong token presses sync and must show the token problem.

End state that proves it: the three screenshots (A, B with the same note, and the token problem).

## Gotchas

- The driver ignores the app started by the harness and launches its own profiles.
- The local cloud runs the real Worker source through Node's TypeScript type stripping, so it needs Node 22.18 or later.
- Never point the driver at the deployed Worker: it makes its own cloud and throws it away.
