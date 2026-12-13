# Feature map

One row per feature. A pull request that adds or moves a feature updates its row.

| Feature | Where on screen | `data-testid` | How to verify |
|---|---|---|---|
| Open the app | Main window on launch: title "Kowhai" and the current platform | `app-root`, `platform` | `pnpm build && pnpm e2e` (`apps/desktop/e2e/open-app.spec.ts`) |
