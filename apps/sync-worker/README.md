# Kowhai cloud (prototype)

A Cloudflare Worker that stores a library's device files and PDFs, for `CloudflareStore` in `packages/sync`. Prototype only: the app syncs through it only in development, when `KOWHAI_SYNC_URL` and `KOWHAI_SYNC_TOKEN` are set (`apps/desktop/src/main/sync-remote.ts`). Only Ezard merges changes to it.

- `worker/index.ts`: the Worker, `LibraryIndex` (one Durable Object per library: file index and versions) and `AccountUsage` (one for the account: stored bytes and writes this month). Files live in the R2 bucket `kowhai-sync-files`.
- `src/`: tests that run the Worker in Miniflare (`pnpm test` runs them on CI).
- `cloudflare.config.ts`, `vite.config.ts`: deploy with the `cf` CLI.

## Limits

The Worker refuses a write past 9 GiB stored, 900,000 writes a month or 95 MiB a file (`MAX_STORED_BYTES`, `MAX_WRITES_PER_MONTH`, `MAX_FILE_BYTES`). R2 bills past its free 10 GB and 1 M writes a month and has no spending cap, so these limits are what keeps the account free.

## Deploy

Needs `cf auth login` on an account with R2 enabled. `SYNC_TOKEN` is a secret of at least 16 characters; keep it outside the repository.

```sh
cd apps/sync-worker
npx cf deploy --dry-run
npx cf deploy --secrets-file <file with SYNC_TOKEN=...>
```

To change the token, run `cf workers secrets update` for `SYNC_TOKEN` and give every computer the new value.
