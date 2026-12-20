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
  - `verify`: `pnpm verify`, building the app first.
- `check (ubuntu-latest)`, `check (macos-latest)` and `check (windows-latest)` stay, because the ruleset requires those names. Each passes only when `scope`, `static`, every `e2e` shard and `verify` passed. On a system that did not run the whole check this time, it says so and follows the Linux result.
- `scope` decides the systems (`systems` output): Linux only, or all three for a manual run, a release tag, or a merge queue run that changes the app version (decisions 0019, 0020).
- Locally, agents run `pnpm typecheck` and `pnpm lint` before pushing (Ezard, 2026-12-20). Tests, e2e and verify still run only on CI.

## What this costs

- More runner jobs per run (5 instead of 3 on a pull request), each installing and building on its own. Install takes about 2 seconds from the pnpm cache and the build about 1 second, so the extra cost is small.
- `main` is no longer checked after it moves. A commit reaches `main` only through the merge queue, which checks it first, so nothing lands unchecked. Run `CI` by hand on `main` before tagging a release, as `docs/packaging.md` already says.
- e2e artifacts are now named `e2e-<system>-<shard>` instead of `e2e-<system>`.
