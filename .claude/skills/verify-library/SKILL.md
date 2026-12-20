---
name: verify-library
description: Drive the Kowhai desktop app (Electron) the way a user does and capture proof. Use after any change that a user could see or feel, before opening a pull request, when a feature in docs/feature-map.md needs checking, or when asked to prove the app works.
---

# Verify the Kowhai desktop app

Kowhai is an Electron + React desktop app. Its surface is one main window. The harness is Playwright's Electron driver in `apps/desktop/verify/run.mjs`, run with `pnpm verify` from the repo root. Every feature it can drive is listed in `docs/feature-map.md`, with one detail file per feature in `features/` next to this skill.

## Launch

1. `pnpm install --frozen-lockfile` once per checkout.
2. `pnpm verify` (Linux without a display: `xvfb-run -a pnpm verify`). The harness runs the built app in `apps/desktop/out`, never the dev server. Before it launches, it compares the build with the app and package sources; when the build is missing or older than any of them, it runs `pnpm build` itself and says which files were newer. `--no-build` makes it stop with that message instead.

The harness starts its own Electron process with a fresh `--user-data-dir` in the system temp folder, so it never touches Ezard's real library or another running instance. Ready means the `app-root` test id is visible in a shown window, not just that the process started.

## Doctor

`pnpm verify --doctor` launches the app, reports the pid it started, the Electron version and whether the user data dir is the isolated temp dir, then closes it. It drives no feature. Run it first whenever a run fails in a way that looks like setup (no window, wrong build, display errors).

- `No build found` or `older than N source file(s)` with `--no-build`: run `pnpm build`, or drop `--no-build`.
- `No display on Linux`: wrap the command in `xvfb-run -a`.
- `Isolated user data dir: no`: the app is ignoring `--user-data-dir`. Stop: a run could change real user data.

## Drive

- All mapped features: `pnpm verify`
- One feature: `pnpm verify --feature open-app` (repeat `--feature` for several)
- One share of the features: `pnpm verify --shard=1/2` runs the first half in registration order, `--shard=2/2` the rest. It works with `--feature` too, splitting the named features. CI runs verify this way (decision 0033).
- Which features a run would drive, without building or launching: `pnpm verify --list` (with `--shard` or `--feature` as needed).
- Each feature is a function in the `features` object in `apps/desktop/verify/run.mjs`. Find elements by `data-testid` from `docs/feature-map.md`, never by position or text that a translation could change.
- A new feature adds its driver there, its row in `docs/feature-map.md` and its file in `features/`, in the same pull request.

## Evidence

Each run writes to `verify-artifacts/<UTC time>/` at the repo root (git-ignored), a shard to `verify-artifacts/<UTC time>-shard-<n>-of-<total>/`, or either to `--out <dir>`:

- `report.md` and `report.json`: PASS or FAIL per check, with the actual value when a check fails.
- One screenshot per feature after its action, and `<feature>-failure.png` when a driver throws.

Proof standards: drive the real user path through the window, not internal setters or test-only routes. Capture the action and the resulting state. When a feature writes files or data, check the written result, not only the screen. Attach `report.md` and the screenshots to the pull request.

Exit code 0 means every check passed, 1 means a check failed, 2 means the harness could not run.

## Cleanup

The harness closes the app it started (killing only its own pid if close fails) and deletes its temp user data dir. It never kills by process name. Evidence stays in `verify-artifacts/` after cleanup. Delete old runs by hand when they pile up.

## Helpers

- `apps/desktop/verify/run.mjs`: the harness. Flags: `--feature <name>` (repeatable), `--shard <n>/<total>`, `--list`, `--out <dir>`, `--doctor`.
- CI runs `pnpm verify` in two shards on Linux, and on macOS and Windows too for a release tag or a manual run (decision 0019), and uploads each shard's `verify-artifacts/` as `verify-<os>-<shard>` (decision 0033).

## Keeping it honest

The feature map goes stale and nothing updates it on its own. At the end of each phase run `/pstack:maintain-verification-skill`.
