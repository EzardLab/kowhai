# 0016 Merge queue instead of updating every open pull request

Date: 2026-12-17.

## Problem

The ruleset requires a branch to be up to date with `main`, so `Update open PRs` merges `main` into every open pull request each time `main` moves. With several lanes merging, `main` moves every few minutes, and `ci.yml` cancels the run in progress for that branch and starts again. On 17 December, 64 of the 169 CI runs since 08:00 Taipei time were cancelled partway, most after about six minutes. PR #80 ran CI three times in fifteen minutes without a code change of its own. Each run takes a macOS runner, and macOS runners are the scarce ones (five at a time on GitHub, one if CI moves to the Mac mini in #76), so the waste slows every lane's merge.

## Decision

Use GitHub's merge queue on `main`.

- `ci.yml` also runs on `merge_group`, so the three required checks (`check (ubuntu-latest)`, `check (macos-latest)`, `check (windows-latest)`) report for queue entries under the same names.
- The ruleset requires the merge queue and no longer requires branches to be up to date. Ezard changes the ruleset; the steps are in the pull request that added this decision.
- `Update open PRs` reads the rules on `main` first. When a `merge_queue` rule is there it leaves open pull requests alone. A manual run for one pull request (`pr` input) still updates that one.
- `CI failure report` comments on the pull request when its queue run fails, since GitHub then takes it out of the queue.

## Why

- CI runs on a pull request when its own commits change, and once more in the queue on exactly what will land. A pull request no longer reruns because someone else merged.
- `main` still only gets commits that passed all three checks combined with the latest `main`, which is what "branches must be up to date" was for.
- Until the ruleset changes, nothing behaves differently, so this can merge first and the switch happens in one settings change.

## Settings

Merge method: merge commit (matches `Merge pull request #N` on `main`). Build concurrency 2, minimum group size 1, maximum group size 5, wait time 1 minute, all entries must pass, status check timeout 60 minutes.

## Not tested yet

Whether an agent can add a pull request to the queue by turning on auto-merge through the API. The first agent merge after the switch tests it. If it can't, agents ask Ezard to press "Merge when ready", or the queue is turned off again and `Update open PRs` takes over by itself.
