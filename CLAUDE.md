# Kowhai

Desktop paper library where people and AI agents read, annotate and review papers together. Electron + React + TypeScript, pnpm workspaces. Desktop only (macOS, Windows, Linux).

## Map

| Path | What lives here | May depend on |
|---|---|---|
| `packages/core` | data types, Yjs structures, every write operation, annotation anchors. No files, network, clock or randomness | yjs, zod |
| `packages/sync` | local and Google Drive change files: read, write, merge, compact | core |
| `packages/agent-runner` | wraps `claude -p`, work folders, result parsing, quote checking | core |
| `packages/importer` | Zotero export files (BibTeX, CSL JSON), DOI and arXiv lookups through doi.org, duplicate checks, adding imported papers through core | core, zod, yjs, citation-js |
| `packages/reader-bridge` | wraps zotero/reader (built copy in `public/zotero-reader`, rebuilt by `scripts/build-zotero-reader.sh`). The only place AGPL code may live. Runs in the renderer, so no Node modules | core, zod |
| `apps/desktop/src/main` | Electron main: windows, files, starting Claude Code, OAuth | all packages |
| `apps/desktop/src/preload` | the `window.kowhai` bridge | electron, `shared` |
| `apps/desktop/src/renderer` | React UI. Talks to main only through `window.kowhai` | core, reader-bridge, `shared` |
| `apps/desktop/src/shared` | types shared by main, preload and renderer | nothing |
| `tools/library-cli` | CLI for agents and tests: import, query, verify | all packages |
| `docs/feature-map.md` | every feature: where it is on screen, its `data-testid`, how to verify it |
| `docs/rules.md` | every enforced rule and where it is enforced |
| `docs/decisions/` | decisions with their reasons, one file each |

## Commands

- `pnpm check`: typecheck, lint, dependency boundaries, unit and property tests
- `pnpm build && pnpm e2e`: build the app and run the Playwright Electron tests (Linux needs `xvfb-run -a pnpm e2e`)
- `pnpm verify`: launch the built app, drive the mapped features, save screenshots and a report in `verify-artifacts/` (Linux needs `xvfb-run -a pnpm verify`)
- `pnpm --filter @kowhai/desktop dev`: run the app

## How we work

1. Restate the problem in your own words before changing code.
2. When unsure, build a small prototype instead of writing a long plan.
3. Write a failing test first, then the code.
4. Run `pnpm check`, `pnpm build && pnpm e2e`, then prove the change in the real app with the `verify-library` skill (`pnpm verify`). A new feature adds its row to `docs/feature-map.md` and its driver to the verify harness.
5. Open a small pull request with one purpose. Attach the evidence: test output and screenshots.
6. Claude reviews the evidence and the types and interfaces, through a reviewer that is not the pull request's author (see Merging).
7. Every correction becomes a lint rule, test or type. Use the `correction-to-rule` skill.

## Parallel work

Up to ten lanes may run at once, each on its own branch. Open a lane only where what it needs has merged and it will not fight another lane over the same files or keep everyone merging `main`. The current lanes and their order are in `docs/decisions/0008-phase-1-order.md`.

- Only the data model lane (phase 1 #1) changes `packages/core`. It lands each core change as a small pull request of its own, before the work that uses it. Another lane that needs a core change gets it through that lane, and merges `main` once it lands.
- The app shell lane owns the renderer frame (window layout, navigation) and gives a way to register views. Other lanes add their screens as registered views and do not edit the frame.
- Every other lane works in its own package or folder. In shared files (`docs/feature-map.md`, `docs/rules.md`, the verify harness) a lane adds only its own rows and drivers.
- Keep pull requests small and merge often.

## pstack

pstack is installed for this project only, pinned to one reviewed commit in `.claude/settings.json` (see `docs/decisions/0001-pstack.md`). Commands take the `pstack:` prefix.

- New features, bugs and refactors: `/pstack:poteto-mode`. Copy edits and style tweaks: just do them.
- Use `tdd`, `no-comments`, `typescript-best-practices`, `how` and `why` as needed.
- Do not use `arena`, `swarm`, Orchestrate, the shipping, autopilot, babysit or worktree-cleanup playbooks, or `statechart`.
- Do not run `/pstack:setup-pstack`: it writes a user-level rule that changes every project. The skill defaults apply.
- A Stop hook (`.claude/hooks/verify-before-stop.mjs`) stops a turn from ending when code under `apps/desktop/src` or `packages/*/src` changed after the last passing `pnpm verify`. Run the verify-library skill, or say why it can't run.

## Merging

Claude reviews and merges every pull request (decision 0035). Ezard no longer reviews them.

- The agent that wrote a pull request does not merge it. A reviewer that is not its author (a fresh agent given the diff, not the author's summary) reviews it first; the author fixes what the review finds.
- A pull request that touches `packages/core` types or write operations, CI, lint or dependency-boundary rules, or Electron main, preload or OAuth gets the deeper review: types and interfaces, how concurrent edits merge under sync, the dependency boundaries, and that no check got weaker.
- Merge once CI passes (the whole check runs on Linux; macOS and Windows run it only for a release tag, a manual run or a version change in the merge queue, decisions 0019 and 0020) and the pull request carries verify output, then post a one-line summary on it.

Ask Ezard before merging a pull request that:

- adds or changes secrets or keys
- adds a dependency or a license, or moves code across the AGPL boundary (`packages/reader-bridge`)
- bumps the version or starts a release
- changes `CLAUDE.md`
- deletes or rewrites people's library data

Never force-push a shared branch, and turn on auto-merge only to put a pull request in the merge queue.

How a pull request gets into `main` depends on whether the `branch protection` ruleset has a merge queue (`gh api repos/{owner}/{repo}/rules/branches/main` lists a `merge_queue` rule):

- **With a merge queue:** you do not need to merge `main` into the branch first; CI on the branch's own commits is enough to ask for review. To merge, add the pull request to the queue (the merge box on GitHub, or turn on auto-merge for it with merge method `merge`). The queue runs CI on the pull request merged with the latest `main` and merges it only if all three checks pass. If that run fails, GitHub takes it out of the queue and `CI failure report` comments on the pull request. `Update open PRs` does nothing while the queue is on. A branch that conflicts with `main` is for its owner to fix: merge `main` into it (merge, never rebase).
- **Without one:** before a pull request is reviewed, and before you merge one, merge the latest `main` into its branch (merge, never rebase or force-push) and wait for CI to pass on that new commit. The `Update open PRs` workflow does this for every open, non-draft pull request whenever `main` moves. It skips a branch that conflicts with `main` and leaves a comment on the pull request: resolving that conflict is the job of whoever owns the branch.

Decision 0016 has why.

Never put keys or tokens in the repo. They go in GitHub Actions secrets. Never weaken a check to get a green build.
