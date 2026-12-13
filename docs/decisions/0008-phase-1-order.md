# 0008 Phase 1 order: at most two lanes at once

Date: 2026-12-13. Phase 0.6. Item numbers are the phase 1 items in the plan; sizes are from [0006](0006-phase-0-review.md).

## Decision

Phase 1 runs in five rounds. Each round has at most two lanes, and the two lanes in a round work in different folders. A round starts when everything it waits on has merged.

| Round | Lane A | Lane B | Waits on |
|---|---|---|---|
| 1 | #1 Data model and local storage (`packages/core`, then `apps/desktop/src/main/library-host.ts`) | App shell: the library and reader screens from the design page, empty, with navigation (`apps/desktop/src/renderer`) | Nothing |
| 2 | #2 Import: DOI, arXiv, PDF and Zotero export files; page text with PDF.js | #3 Reading and annotation: keep zotero/reader highlights in core, reopen them, mark ones that no longer match | Round 1 |
| 3 | #5 Agent work and review: quote checking and recorded fixtures from 0.4, agent tasks (including finding papers on a topic), the pending list and the review screen | #4 Notes: Tiptap in Yjs, then citing an annotation | #5 waits on #2; #4 waits on #3 |
| 4 | #6 Versions and export | #7 Sync as a feature: sync status on the real screens, annotations and notes in the synced library | Round 3 |
| 5 | #8 Packaging for macOS, Windows and Linux | | Round 4 |

## Why this order

- **#1 first and alone in core.** Every other item reads and writes through core's types and write functions. The app shell runs beside it because it touches only the renderer and needs no data.
- **#2 and #3 next.** They are the two halves of "read a paper": getting it in and reading it. They touch different folders (import code and `tools/library-cli` against `packages/reader-bridge` and the reader screen).
- **#5 after #2.** Quote checking needs real page text from #2. #5 is the core of the product, so it gets the lane that is free first.
- **#4 after #3.** Its basic editor could start earlier, but citing an annotation needs #3, and keeping two lanes is the limit.
- **#7 late.** The engine is done; what is left is syncing the annotations and notes that #3 and #4 create, and that has to wait for them.

## Rules while both lanes run

- **Core changes go first, alone.** A lane that needs a new type or write function in `packages/core` opens a small pull request for that change only. The other lane merges `main` into its branch after it lands.
- **Shared files.** `docs/feature-map.md`, `docs/rules.md` and the verify harness: each lane adds only its own rows and drivers.
- **Small pull requests.** Each item is several pull requests with one purpose each, with verify output attached.
- **Pull requests on the review list in `CLAUDE.md`** (core types and write functions, Electron main, new dependencies and others) say so in their first line, so Ezard can find them. #1 and the core parts of #3, #4 and #5 are on that list, and so are the new dependencies: citation-js, Tiptap, isomorphic-git and electron-builder.

## Design and interface skills

The design tokens and components are in place (`docs/design/README.md`). #3, #4 and #5 build their screens from them and from the screens on the design page. The interface skills named in the plan (impeccable and others) are not installed yet; installing them is a separate pull request with its own decision, pinned to a reviewed version like pstack.
