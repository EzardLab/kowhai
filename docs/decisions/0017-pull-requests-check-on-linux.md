# 0017 Pull requests run the whole check on Linux; the merge queue runs all three

Date: 2026-12-17.

## Problem

Every pull request ran the whole check on macOS, Windows and Linux, then ran it again on all three in the merge queue (decision 0016). GitHub's free plan runs five macOS jobs at a time, so with a dozen pull requests open the macOS jobs waited in line, and most of a pull request's time went to waiting for checks rather than to its code.

## Decision

- On `pull_request`, `ci.yml` runs the whole check (typecheck, lint, boundaries, unit and property tests, build, e2e, verify) on Linux only.
- The `check (macos-latest)` and `check (windows-latest)` jobs still run on a pull request, because the ruleset requires those three names before a pull request can enter the queue. On a pull request they run on a Linux runner and only print a line saying the merge queue runs that system.
- On `merge_group` and `workflow_dispatch`, all three systems run the whole check, as before. (`push` to `main` ran all three too until decision 0018.)

## Why

- `main` still gets only commits that passed the whole check on all three systems, merged with the latest `main`: the queue checks that, and a placeholder never runs in the queue.
- A pull request no longer takes a macOS runner, so macOS jobs are spent once per queue entry instead of twice per pull request.
- A failure that shows only on macOS or Windows now shows up in the queue instead of on the pull request. GitHub takes the entry out of the queue and `CI failure report` comments with the failing step, so the owner fixes it on the branch.

## Grouped queue runs

The queue merges up to five pull requests per group. Each queue entry gets its own `gh-readonly-queue/main/pr-…` ref and its own `merge_group` run, so the `ci-${{ github.ref }}` concurrency group never cancels one entry's run for another's.

## To check a macOS or Windows change before the queue

Run CI by hand on the branch (`workflow_dispatch`, from the Actions tab or `gh api -X POST repos/EzardLab/kowhai/actions/workflows/ci.yml/dispatches -f ref=<branch>`). That run checks all three systems.
