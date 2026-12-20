# 0040 Shared libraries can sync through Cloudflare beside Google Drive

Date: 2026-12-20. Prototype and measurements, pull request [#216](https://github.com/EzardLab/kowhai/pull/216). Decided by Ezard and Claude on 2026-12-20. Only Ezard merges anything Cloudflare-related (his rule, 2026-12-20).

## Problem

Shared libraries come after phase 1 ([0007](0007-v1-scope.md)). Sync today goes through Google Drive with the `drive.file` scope only ([0005](0005-drive-sync.md)): Kowhai sees only the files it created. It cannot see a folder someone else shared unless the person picks that folder through the Google Picker, and whether picking a folder grants its files is untested. Zotero groups, by comparison, keep their files on the group owner's 300 MB free quota.

So the question was: can a small server Kowhai controls hold a shared library, for free, without changing the sync engine?

## Decision

1. **Cloudflare is an extra backend, not a replacement.** Personal libraries keep Google Drive as the default. A shared library may live on Cloudflare.
2. **One library has one backend at a time.** A library can move from one backend to the other: upload its full state and PDFs to the new one, switch, keep the old copy. Not built yet.
3. **Account binding has to generalise.** 0005 ties a library to one Google account (`checkAccountBinding`). Later it becomes "one backend plus one identity".
4. **Shape.**

| Part | Where |
|---|---|
| Worker (`kowhai-sync`): routes `/v1/libraries/<id>/devices/...` and `/v1/libraries/<id>/papers/<sha256>/content`, bearer token, limits | `apps/sync-worker/worker/index.ts` |
| `LibraryIndex`: one Durable Object per library, SQLite table of files (kind, id, name, size, version) | same file |
| `AccountUsage`: one Durable Object for the account, SQLite counters for stored bytes and writes per month | same file |
| R2 bucket `kowhai-sync-files`: device files and PDFs, under `libraries/<id>/devices/` and `libraries/<id>/papers/` | `apps/sync-worker/cloudflare.config.ts` |
| `CloudflareStore`: implements `RemoteStore` and `RemotePaperFiles` | `packages/sync/src/cloudflare-store.ts` |
| Tests against the real Worker in Miniflare | `apps/sync-worker/src/cloud-sync.test.ts`, `packages/sync/src/cloudflare-store.test.ts` |

`LibrarySync` and `PaperFileSync` run on `CloudflareStore` unchanged: one device file per device, one writer per file, PDFs named by their sha256, as in 0005.

## Why each choice

- **Durable Objects for the index, R2 for the files.** Two options were weighed:
  - (a) Durable Objects only. No billing risk on the free plan (it stops at the limit) and no R2 to enable. But 5 GB for the whole account, 1 GB per object, and 2 MB per row or value, so PDFs would have to be chunked. Past the free tier storage costs $0.20/GB-month.
  - (b) Durable Objects for the index and R2 for the files (chosen). No chunking. R2 costs $0.015/GB-month, about 13 times cheaper, with free egress and faster large downloads. But R2 bills past its free tier and has no spending cap.
  - Ezard chose (b) after seeing what chunking would cost and the price.
- **The Worker never lists R2.** R2 bills a List as a Class A operation, the same as a write. Listing device files or PDFs reads the library's `LibraryIndex` instead, which also hands out version numbers (one counter per library, bumped on every write).
- **Device files are compressed on the client; PDFs are not.** Measured on Ezard's library:
  - `library.kowhai` 0.93 MB; brotli takes it to 0.21 MB (-77%).
  - PDFs: gzip -17%, brotli -26% overall, from 1% to 83% per file. 23 of the 38 PDFs over 2 MB stay over 2 MB after brotli, so compression would not have saved chunking either.
  - So `CloudflareStore` brotli-compresses each device file (quality 9) and starts it with the 4-byte mark `KWB1`; a file without the mark is read as it is. PDFs are stored byte for byte. A PDF is never re-encoded, because its sha256 is its identity.
- **The PC hashes; R2 checks.** Kowhai computes the sha256 from the PDF bytes on the PC (`sha256Of` in `packages/sync/src/paper-files.ts`, used on import and in `library-host.ts`) and sends it in the address. The Worker does not hash: the free plan gives it 10 ms of CPU per request. It passes the hash to R2 `put`, which refuses bytes that do not match (the Worker answers 400 and stores nothing). `PaperFileSync` checks the hash again after download.
- **A paper already stored is not written again.** A `PUT` for a sha256 the index already has answers with the stored file and writes nothing.
- **The Worker runs only Web APIs.** Rule `sync-worker-runtime-only` (dependency-cruiser): files in `apps/sync-worker/worker/` import only `cloudflare:workers` and each other. Workers has no Node modules and cannot load workspace packages, which is why compression lives in `CloudflareStore`, not the Worker.
- **Tests run the Worker in Miniflare directly.** `@cloudflare/vitest-pool-workers` needs Vitest 4 and the repo has Vitest 5, so the tests start Miniflare 5 themselves. New dev dependencies, none in the app: `miniflare`, `@cloudflare/workers-types`, `cf`, `@cloudflare/vite-plugin`, `vite`.

## Free plan and cost guard

Free-plan limits used (Cloudflare documentation, December 2026):

| Service | Free | Past it |
|---|---|---|
| Workers | 100,000 requests a day, 10 ms CPU a request | stops |
| Durable Objects | 100,000 requests a day, 13,000 GB-s a day, 5 GB stored | stops |
| R2 | 10 GB-month stored, 1 M Class A and 10 M Class B operations a month | bills |

Cloudflare spend limits cover only Workers and Durable Objects on the paid plan, not R2. So the Worker guards R2 itself, in `AccountUsage` and `writeObject`:

- It refuses a write past 9 GiB stored or 900,000 writes this month (507 `storageQuotaExceeded`), and a file over 95 MiB (413). A write without `Content-Length` gets 411. Environment variables `MAX_STORED_BYTES`, `MAX_WRITES_PER_MONTH` and `MAX_FILE_BYTES` change the limits.
- Space is reserved before the write and given back if R2 refuses it.
- Reads need no cap: 100,000 Worker requests a day keep R2 reads under 10 M a month.
- `CloudflareStore` does not retry a 507.
- A $1 `billing_budget_alert` was added to the account beside Cloudflare's automatic $10/20/50/100 alert. Both only alert; neither caps spending.

This reasoning breaks if the account moves to Workers Paid, if anything else writes to the bucket directly, or if the caps are raised.

## Numbers

Deployed on 2026-12-20 with the `cf` CLI 1.2.0 (`cloudflare.config.ts`, Cloudflare Vite plugin) as Worker `kowhai-sync` on workers.dev, bucket `kowhai-sync-files`. Measured from Ezard's PC in Taiwan with his real library: 341 papers, 111 PDFs, 228 MB of PDFs, 38 PDFs over 2 MB (158 MB of the 228), the largest 15.20 MB.

| Step | Time | Requests |
|---|---:|---:|
| First upload of the library | 1.01 s | 2 |
| First download on a second device (then its own upload) | 1.04 s | 3 |
| Quiet sync (nothing new) | 0.06-0.09 s | 1 |
| Sync after one small edit | 1.28 s | 2 |
| Receiving that edit on the other device | 0.63 s | 2 |
| Upload the 15.2 MB PDF | 7.47 s | 1 |
| Download it again (sha256 matches) | 2.48 s | 1 |

- A quiet sync is one Worker request, so the free plan's 100,000 a day covers about 70 devices syncing every minute all day, or about 200 at 8 hours a day.
- Each edit re-uploads the whole compressed library (about 0.22 MB here), as the Drive store does. Fine at this size; a much larger library needs incremental updates.
- A direct `createPaperFile` of a PDF already stored still sends its bytes (6.9 s) before the Worker answers. `PaperFileSync` lists first, so it never does this. Small follow-up: check before sending.

## Security, deferred

Ezard deferred these on 2026-12-20 until Google sign-in. All are required before a token goes to anyone else.

- **Per-member identity.** Today there is one shared bearer token, `SYNC_TOKEN` (a Worker secret, at least 16 characters, compared in constant time). Anyone with it can read and write every library.
- **Per-device file ownership.** Today any token holder can overwrite any device file. Ownership alone does not stop damage: under a CRDT any writer can delete content through its own file. It needs identity plus versions to restore from ([0014](0014-versions-and-export.md)).
- **Floods of wrong-token requests.** Each one costs a Worker request before the Worker can refuse it with 401. Stopping them needs a custom domain with a WAF rate rule or Cloudflare Access, neither possible on workers.dev. Worst case today: the daily request limit runs out and nobody syncs until the next day. No charge.
- **Keeping the token on the PC.** It should go in Electron `safeStorage`, not a plain file. On Windows DPAPI still lets any program running as the same user read it.

## Not done yet

- Wiring into the app (step 4, in progress on #216).
- Google sign-in and members.
- WebSockets or other real-time updates.
- Moving a library between backends.
- Incremental updates instead of re-uploading the whole library.
