# 0019 macOS and Windows are checked only for a release

Date: 2026-12-17. Replaces the parts of decisions 0016, 0017 and 0018 that say the merge queue checks all three systems.

## Problem

The merge queue ran the whole check on macOS, Windows and Linux. macOS took about nine and a half minutes where Linux took five, and its runners are scarce: some jobs waited 5 to 20 minutes, and 3 of the 8 failed queue runs among the last 39 failed only because GitHub never found a macOS runner.

## Decision

- `ci.yml` runs the whole check on Linux only for pull requests, the merge queue and pushes to `main`.
- `package.yml` calls `ci.yml` on a `v*` tag, where it runs the whole check on all three systems. The draft release is made only when those checks and all three installers pass.
- A manual run of `CI` or `Package` also checks all three systems, on any branch.
- `check (macos-latest)` and `check (windows-latest)` still report from a short Linux job, because the ruleset requires those names. The ruleset does not change.

## What this costs

- `main` can now hold a commit that fails on macOS or Windows. It shows at the next release, mixed with everything merged since the last one, so finding the cause takes longer. This has happened in the queue: in run 50030210260, `pnpm verify` failed on macOS and Windows and passed on Linux.
- To limit that, run `CI` by hand on a branch that changes files, paths, processes, windows or shortcuts, and on `main` before tagging a release (`docs/packaging.md`).
