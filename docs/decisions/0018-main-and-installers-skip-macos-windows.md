# 0018 Pushes to main check on Linux; installers build only for release tags and manual runs

Date: 2026-12-17.

## Problem

After decision 0017, macOS and Windows runners were still used twice for every merge that the queue had already checked:

- `ci.yml` ran the whole check on all three systems on the push to `main`, on the same code the merge queue had just checked on all three.
- `package.yml` built installers on all three systems on every push to `main`, and on pull requests that touched packaging files.

## Decision

- On `push` to `main`, `ci.yml` runs the whole check on Linux only. The macOS and Windows jobs report from a short Linux job, as on a pull request.
- `package.yml` runs only on a pushed `v*` tag and by hand (`workflow_dispatch`). The tag run still builds all three installers, opens each packaged app and makes the draft release, so the release path is unchanged.

## Why

- Every commit on `main` came through the merge queue, which ran the whole check on all three systems on exactly that merge. The Linux run on `main` still catches a broken `main` quickly.
- Installers matter at a release. A packaging change can be checked before it merges by running `Package` by hand on its branch.
