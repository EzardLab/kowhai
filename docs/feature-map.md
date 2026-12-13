# Feature map

One row per feature. A pull request that adds or moves a feature updates its row, its driver in `apps/desktop/verify/run.mjs` and its file in `.claude/skills/verify-library/features/`. The `verify-library` skill explains how to run them.

| Feature | Where on screen | `data-testid` | How to verify |
|---|---|---|---|
| Open the app | Main window on launch: title "Kowhai", the kowhai window icon, the current platform and the app version | `app-root`, `platform`, `app-version` | `pnpm verify --feature open-app` ([detail](../.claude/skills/verify-library/features/open-app.md)); `pnpm e2e` (`apps/desktop/e2e/open-app.spec.ts`) |
| Run `claude -p` | None yet: `window.kowhai.agent.selfTest()` runs a fixed test prompt from Electron main (`apps/desktop/src/main/agent-self-test.ts`), built on `runClaude()` in `packages/agent-runner` | none | `pnpm test` (`packages/agent-runner/src/*.test.ts`, fake claude on all three systems); `pnpm e2e` (`apps/desktop/e2e/agent-self-test.spec.ts`); decision and real-CLI results in [0002](decisions/0002-claude-p-runner.md) |
| Read a PDF and highlight it | "Open a PDF" picker under the header; the PDF opens in zotero/reader below it; highlights appear in "Annotations from the reader" on the right | `open-pdf`, `open-pdf-name`, `reader-frame`, `annotation-events`, `annotation-event`, `reader-error` | `pnpm verify --feature read-pdf` ([detail](../.claude/skills/verify-library/features/read-pdf.md)); `pnpm e2e` (`apps/desktop/e2e/read-pdf.spec.ts`) |
| Sync the library through Google Drive | None yet: `LibrarySync` in `packages/sync` merges one file per device through `GoogleDriveStore` (or `LocalFolderStore`) | none | `pnpm test` (`packages/sync/src/*.test.ts`, fake Drive at the HTTP level, 1,000-run property test); decision and request counts in [0004](decisions/0004-drive-sync.md) |
