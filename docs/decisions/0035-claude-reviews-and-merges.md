# 0035 Claude reviews and merges pull requests

Date: 2026-12-20. Ezard's decision. Replaces the list in `CLAUDE.md` of pull requests that only Ezard reviews and merges.

## Problem

During the UX push of 2026-12-20, ten lanes and follow-up agents opened pull requests faster than one person could review them. Every pull request that touched `packages/core`, CI, Electron main or preload waited for Ezard, and the work built on a core change could not start until that review was done. His review became the slowest step in every chain.

## Decision

- Claude reviews and merges every pull request. Ezard said: "我不審查了，全部交由你審查".
- The agent that wrote a pull request does not merge it. A reviewer that is not its author, given the diff rather than the author's summary, reviews it first.
- Pull requests that touch core types or write operations, CI, lint or boundary rules, or Electron main, preload or OAuth get a deeper review: types and interfaces, how concurrent edits merge under sync, the dependency boundaries, and that no check got weaker.
- A merge still needs green CI and verify output, goes through the merge queue, and gets a one-line summary on the pull request.
- Ezard is still asked first about secrets or keys, new dependencies or licenses and the AGPL boundary, version bumps and releases, and changes that delete or rewrite people's library data. These are hard to undo or reach outside the repository. Changes to `CLAUDE.md` are Claude's to decide too (Ezard: "以後要不要放也你決定").

## What this costs

- No person reads core and Electron main changes before they land. The checks (types, property tests, boundaries, e2e, verify) and the independent reviewer are the guard. A mistake found later is fixed by a new pull request, and versions (decision 0014) can restore a library.
- Ezard follows along through the one-line summaries and can take back any part of this at any time.
