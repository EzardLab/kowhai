# Enforced rules

Each rule is enforced by a check, not by asking. When a review correction becomes a new rule, add its row here in the same pull request.

| Rule | Why | Enforced by |
|---|---|---|
| Renderer cannot import Node modules, electron, main, preload or packages other than core and reader-bridge | Electron security, clear process boundary | dependency-cruiser `renderer-no-node`, `renderer-no-electron`, `renderer-only-core-reader-bridge-and-shared`; renderer tsconfig has no Node types |
| reader-bridge cannot import Node modules | It runs inside the sandboxed renderer | dependency-cruiser `reader-bridge-no-node` |
| Main does not import renderer or preload; preload imports only electron and `shared`; `shared` imports nothing | Process boundary | dependency-cruiser `main-no-renderer`, `preload-only-shared`, `shared-is-leaf`, `shared-no-node` |
| `packages/core` has no files, network, process, clock or randomness | Testable and replayable | dependency-cruiser `core-no-node`, `core-only-yjs-zod`; ESLint `no-restricted-globals`, `no-restricted-properties`, `no-restricted-syntax` |
| sync, agent-runner and reader-bridge do not import each other or apps/tools | One-way dependency tree | dependency-cruiser `packages-only-core`, `packages-no-apps-or-tools` |
| zotero/reader (AGPL) only in `packages/reader-bridge` | Keep AGPL code in one place | dependency-cruiser `agpl-only-in-reader-bridge`; the built reader lives in `packages/reader-bridge/public/zotero-reader/` and is rebuilt only by `packages/reader-bridge/scripts/build-zotero-reader.sh` |
| No `any`; type assertions only in `boundaries/` | Types must catch mistakes | ESLint `@typescript-eslint/no-explicit-any`, `consistent-type-assertions` |
| Agent output is pending until a member verifies it; only `verifyClaim`, `verifyPaperCandidate` and `verifyCollectionSuggestion` return a verified item, and only `verifyCollectionSuggestion` puts a suggested paper in a folder | An agent's result can never count as confirmed by mistake (decision 0007, 0009) | Types in `packages/core/src/library/types.ts` (the verified mark is added only in `library/boundaries/reviewed.ts`); `review-types.test.ts`; property tests in `library.property.test.ts` and `collection-suggestions.test.ts` |
| Main reads a Zotero export's attachments only inside the folder of the picked `.rdf` (which must be on disk and hold the imported text), and only files that start like a PDF and are at most 500 MB | The RDF names files by path, and a crafted export must not make main read anything else on the computer (decision 0011) | `apps/desktop/src/main/zotero-files.ts`; `zotero-files.test.ts` (`..`, absolute paths, `file:` URLs, percent-encoded `..`, a link pointing out) and `import-calls.test.ts` (a path that does not name the picked file, an `.rdf` that is not there or holds other text) |
| `JSON.parse` only in `boundaries/` parse helpers | External data always goes through zod | ESLint `no-restricted-syntax` |
| `useEffect` only in `apps/desktop/src/renderer/hooks/` | Effects hide data flow | ESLint `no-restricted-syntax` |
| No comments; a TODO must name an issue: `// TODO(#123): ...` | Comments go stale | ESLint `kowhai/no-comments`; inline `eslint-disable` is turned off |
| No circular imports; every import resolves | Clear dependency order | dependency-cruiser `no-circular`, `not-to-unresolvable` |
| Every pull request passes typecheck, lint, boundaries, unit, property and Electron tests on Linux, on its own and again in the merge queue (decision 0019) | Catch errors before merge | `.github/workflows/ci.yml` |
| A release is drafted only after the whole check passed on macOS, Windows and Linux for its tag (decision 0019) | Catch macOS and Windows errors before anyone installs them | `.github/workflows/package.yml` (`checks` job, which `draft release` needs) |
| Outside contributors sign the CLA before their pull request is merged | Keeps the right to relicense Kowhai later (decision 0004) | `.github/workflows/cla.yml` (CLA Assistant Lite) |
| A pull request merges only after CI passed on it combined with the latest `main` | CI must test what will land, not an older `main` | ruleset `branch protection`: with a merge queue, the queue runs `.github/workflows/ci.yml` (`merge_group`) before merging; without one, branches must be up to date and `.github/workflows/update-prs.yml` merges `main` into open pull requests and re-runs CI (decision 0016) |
| Text colours keep 4.5:1 and control borders, focus rings and the agent's dashed border keep 3:1 on the surfaces they are meant for, in light and dark | Readable in both themes | `apps/desktop/src/renderer/design/tokens.test.ts` |
| Installers build for macOS, Windows and Linux and the packaged app opens with its icon, for each release tag and on a manual run | Catch packaging breaks before a release | `.github/workflows/package.yml` (`pnpm package`, then `apps/desktop/scripts/smoke-packaged.mjs`) |
