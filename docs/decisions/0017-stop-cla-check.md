# 0017 Stop the CLA check while only Ezard contributes

Date: 2026-12-17.

## Problem

The CLA workflow from [0004](0004-cla.md) never started on a pull request. All 100 of its latest `pull_request_target` runs ended in `startup_failure`, before and after the repository moved to EzardLab, and with the organization's Actions settings allowing all actions. Every pull request carried a red CLA run.

## Decision

Ezard will be the only contributor, so the check has nothing to do. `.github/workflows/cla.yml` is removed.

`CLA.md` stays as it is, so the check can come back if outside contributions open. To bring it back, restore the workflow from git history, find why it failed to start, and check that the action still runs (its repository was archived in March 2026, see 0004). The `cla-signatures` branch is left alone.
