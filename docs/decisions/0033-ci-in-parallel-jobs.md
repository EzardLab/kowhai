# 0033 CI runs its parts at the same time, and not again on main

Date: 2026-12-20. Changes how `ci.yml` is laid out; which systems run the whole check stays as decisions 0019 and 0020 say.

## Problem

- One CI run took about 8 minutes, in one job: about 80 seconds of install, typecheck, lint, boundaries, unit tests and build, then 233 seconds of e2e (50 specs, one worker) and 172 seconds of `pnpm verify`, one after the other.
- A type or lint error showed only at the end of those 8 minutes, because the later steps ran anyway (`!cancelled()`). On 2026-12-20, 5 of the 7 failed agent runs were type or lint errors.
- A pull request ran the whole check up to three times: on its branch, in the merge queue, and again on the push to `main`. The merge queue already checked the exact commit that lands on `main`, so the third run checked the same code again, and it was often cancelled by the next merge (3 of the last 8).

## Decision

- `ci.yml` no longer runs on push to `main`. It runs on pull requests, in the merge queue, by hand and when `package.yml` calls it for a release tag.
- The check is split into jobs that run at the same time on each system that runs the whole check:
  - `static`: install, typecheck, lint, boundaries, unit and property tests, the OAuth secrets check.
  - `e2e`: the Playwright tests in two shards (`--shard=1/2`, `--shard=2/2`), each building the app first.
  - `verify`: `pnpm verify` in two shards (`--shard=1/2`, `--shard=2/2`), each building the app first. See "Verify in two shards" below.
- `check (ubuntu-latest)`, `check (macos-latest)` and `check (windows-latest)` stay, because the ruleset requires those names. Each passes only when `scope`, `static`, every `e2e` shard and every `verify` shard passed. On a system that did not run the whole check this time, it says so and follows the Linux result.
- `scope` decides the systems (`systems` output): Linux only, or all three for a manual run, a release tag, or a merge queue run that changes the app version (decisions 0019, 0020).
- Locally, agents run `pnpm typecheck` and `pnpm lint` before pushing (Ezard, 2026-12-20). Tests, e2e and verify still run only on CI.

## What this costs

- More runner jobs per run (5 instead of 3 on a pull request), each installing and building on its own. Install takes about 2 seconds from the pnpm cache and the build about 1 second, so the extra cost is small.
- `main` is no longer checked after it moves. A commit reaches `main` only through the merge queue, which checks it first, so nothing lands unchecked. Run `CI` by hand on `main` before tagging a release, as `docs/packaging.md` already says.
- e2e artifacts are now named `e2e-<system>-<shard>` instead of `e2e-<system>`, and verify artifacts `verify-<system>-<shard>` instead of `verify-<system>`.

## Verify in two shards

Added 2026-12-20, after the jobs above ran at the same time.

- Problem: `pnpm verify` drove every feature (52) one after another in one job, about 3 minutes 20 seconds on Linux. With e2e in two shards it became the slowest part of CI.
- Decision: `apps/desktop/verify/run.mjs` takes `--shard=<index>/<total>`. It splits the features that would run (all registered ones, or those named with `--feature`) into `<total>` contiguous runs in registration order, whose sizes differ by at most one, and runs number `<index>`. Contiguous runs keep the order a full run uses, so a driver that runs after another in a full run still does in its shard. `--list` prints the features a run would drive, without building or launching anything; `apps/desktop/verify/shard.test.mjs` uses it to check that every registered feature lands in exactly one of the two shards.
- A shard writes its evidence to `verify-artifacts/<UTC time>-shard-<index>-of-<total>/`, with its own `report.md`, `report.json` (which records the shard) and screenshots. CI runs `verify (<system>, 1/2)` and `verify (<system>, 2/2)` and uploads `verify-<system>-1` and `verify-<system>-2`.
- Cost: one more runner job per system, each installing and building on its own (a few seconds). Each shard launches the app with a fresh user data dir, so a driver placed first in shard 2 starts from an empty library, as it would with `--feature`. A driver that needs another driver's state must set it up itself.
- The verify-before-stop hook counts a passing shard report like any other passing report, as it already counts a passing `--feature` run.
