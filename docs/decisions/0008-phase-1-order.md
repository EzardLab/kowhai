# 0008 Phase 1 order and parallel lanes

Date: 2026-12-13. Phase 0.6. Item numbers are the phase 1 items in the plan; sizes are from [0006](0006-phase-0-review.md).

Changed later on 2026-12-13: the first version ran phase 1 in five rounds of at most two lanes. Ezard asked for more work to run at once, so up to ten lanes may now run, under the rules in the "Parallel work" section of `CLAUDE.md`.

## Decision

Six lanes start now. Three more start once #1's core types have merged.

| Item | Works in | Starts | Waits on before it can finish |
|---|---|---|---|
| #1 Data model and local storage | `packages/core`, then `apps/desktop/src/main/library-host.ts` | Now | Nothing |
| App shell | The renderer frame: window layout, navigation and a way to register views | Now | Nothing |
| #2 Import: DOI, arXiv, PDF and Zotero export files; page text with PDF.js | Its own import code and `tools/library-cli` | Now | #1's paper type and write functions |
| #3 Reading and annotation: keep zotero/reader highlights in core, reopen them, mark ones that no longer match | `packages/reader-bridge` and the reader view | Now | #1's annotation type; the app shell for its view |
| #5 Agent work and review: quote checking and recorded fixtures from 0.4, agent tasks (including finding papers on a topic), the pending list and the review screen | `packages/agent-runner` and the review view | Now, with test page text | #1's pending and verified types; #2's page text for real papers |
| #8 Packaging for macOS, Windows and Linux | Build configuration and the release workflow | Now | The other items, before the final check on three systems |
| #4 Notes: Tiptap in Yjs, then citing an annotation | The notes view | After #1's core types merge | #3 for citing an annotation |
| #6 Versions and export | Export code | After #1's core types merge | #2 to #5 for the data it exports |
| #7 Sync as a feature: sync status on the real screens, annotations and notes in the synced library | `packages/sync` and the sync status view | After #1's core types merge | #3 and #4 for what it syncs |

## Why

- **#1 owns `packages/core`.** Every other item reads and writes through core's types and write functions, so one lane changes core and lands each change as a small pull request first. Others merge `main` after it.
- **The app shell owns the frame.** The reader, review and notes screens are registered as views, so the lanes building screens do not edit the same layout file.
- **#2, #3, #5 and #8 start now.** Each lives in its own package or folder and can build against test data until the core types it needs have merged.
- **#4, #6 and #7 wait for #1's core types.** They mostly write data in shapes that #1 defines, so starting earlier would mean redoing work.

## Rules while lanes run in parallel

The rules are in the "Parallel work" section of `CLAUDE.md`: only #1 changes core, the app shell owns the frame, every other lane stays in its own folder and adds only its own rows to shared files, and pull requests stay small and merge often.

When `main` moves, the `Update open PRs` workflow merges it into each open branch, but GitHub holds the CI run it starts for approval, because the push comes from the workflow's own bot. The required checks then stay "expected" and the pull request cannot merge, even though the dispatched CI run passed (seen on #34 on 2026-12-13). Until that workflow is fixed, the lane that owns a branch merges `main` into it itself and pushes, so CI runs on its own push.

Pull requests on the review list in `CLAUDE.md` (core types and write functions, Electron main, new dependencies and others) say so in their first line, so Ezard can find them. #1 and the core parts of #3, #4 and #5 are on that list, and so are the new dependencies: citation-js, Tiptap, isomorphic-git and electron-builder.

## Design and interface skills

The design tokens and components are in place (`docs/design/README.md`). #3, #4 and #5 build their screens from them and from the screens on the design page. The interface skills named in the plan (impeccable and others) are not installed yet; installing them is a separate pull request with its own decision, pinned to a reviewed version like pstack.
