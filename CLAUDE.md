# Kowhai

Desktop paper library where people and AI agents read, annotate and review papers together. Electron + React + TypeScript, pnpm workspaces. Desktop only (macOS, Windows, Linux).

## Map

| Path | What lives here | May depend on |
|---|---|---|
| `packages/core` | data types, Yjs structures, every write operation, annotation anchors. No files, network, clock or randomness | yjs, zod |
| `packages/sync` | local and Google Drive change files: read, write, merge, compact | core |
| `packages/agent-runner` | wraps `claude -p`, work folders, result parsing, quote checking | core |
| `packages/reader-bridge` | wraps zotero/reader. The only place AGPL code may live | core |
| `apps/desktop/src/main` | Electron main: windows, files, starting Claude Code, OAuth | all packages |
| `apps/desktop/src/preload` | the `window.kowhai` bridge | electron, `shared` |
| `apps/desktop/src/renderer` | React UI. Talks to main only through `window.kowhai` | core, `shared` |
| `apps/desktop/src/shared` | types shared by main, preload and renderer | nothing |
| `tools/library-cli` | CLI for agents and tests: import, query, verify | all packages |
| `docs/feature-map.md` | every feature: where it is on screen, its `data-testid`, how to verify it |
| `docs/rules.md` | every enforced rule and where it is enforced |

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
6. Ezard reviews the evidence and the types and interfaces, not every line.
7. Every correction becomes a lint rule, test or type. Use the `correction-to-rule` skill.

Never put keys or tokens in the repo. They go in GitHub Actions secrets. Never weaken a check to get a green build.
