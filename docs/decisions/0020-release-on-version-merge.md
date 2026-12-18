# 0020 Merging a version change checks all three systems and tags the release

Date: 2026-12-18. Adds to decision 0019.

## Problem

After 0019, a release took three manual steps after the version pull request merged: run `CI` by hand on `main`, push the tag on the right commit, wait for `Package`. Each step could be forgotten or done on the wrong commit. The 0.1.1 tag was first pushed on a 488-commit-old commit from another branch, and the 0.1.3 check had to be started by hand.

## Decision

- In the merge queue, `ci.yml`'s `scope` job compares `apps/desktop/package.json`'s `version` between the queue's base and head. When it changed, `check (macos-latest)` and `check (windows-latest)` run the whole check, as for a release tag. Other merges stay on Linux only.
- `release-tag.yml` runs on each push to `main` that touches `apps/desktop/package.json`. When the version differs from the previous commit's and the tag `v<version>` does not exist, it tags the pushed commit through the API and starts `package.yml` for that tag with `workflow_dispatch`. A tag made with `GITHUB_TOKEN` does not start other workflows by itself, but a `workflow_dispatch` does.
- `package.yml` is unchanged: on the tag it runs the whole check on all three systems again, builds and launch-tests the installers, and only then makes a **draft** release. A person still publishes it.
- `release-tag.yml` can be run by hand on `main`; it then tags the current version if that tag does not exist.

## What this costs

- Merging a version pull request starts a release. Merge it only when `main` is ready.
- The version pull request needs macOS and Windows runners in the merge queue, where a scarce macOS runner can take it out of the queue. Add it again; other pull requests are not slowed.
- The tag job has write access to the repository's contents and can start workflows. It runs only on `main`, never on pull requests, and never moves or deletes a tag.

## What was tested

- Not run before merging: the merge queue `scope` job and `release-tag.yml` run only on `merge_group` and on pushes to `main`. The first version pull request after this one is their test; if either fails, the manual steps in `docs/packaging.md` still work.
