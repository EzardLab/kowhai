# Feature map

One row per feature. A pull request that adds or moves a feature updates its row, its driver in `apps/desktop/verify/run.mjs` and its file in `.claude/skills/verify-library/features/`. The `verify-library` skill explains how to run them.

| Feature | Where on screen | `data-testid` | How to verify |
|---|---|---|---|
| Open the app | Main window on launch: title "Kowhai", and a line with the current platform and the app version | `app-root`, `platform`, `app-version` | `pnpm verify --feature open-app` ([detail](../.claude/skills/verify-library/features/open-app.md)); `pnpm e2e` (`apps/desktop/e2e/open-app.spec.ts`) |
| Read a PDF and highlight it | "Open a PDF" picker under the header; the PDF opens in zotero/reader below it; highlights appear in "Annotations from the reader" on the right | `open-pdf`, `open-pdf-name`, `reader-frame`, `annotation-events`, `annotation-event`, `reader-error` | `pnpm verify --feature read-pdf` ([detail](../.claude/skills/verify-library/features/read-pdf.md)); `pnpm e2e` (`apps/desktop/e2e/read-pdf.spec.ts`) |
