# Start where you left off

Kowhai starts on the screen, folder, paper and window size it was closed with.

## Sub-features

- The last screen, library folder, whether the folder column is closed, and the last opened paper are kept in `localStorage` under `kowhai.place` (`apps/desktop/src/renderer/shell/place.ts`), on this computer only.
- Closed on the reader: the last paper opens by itself at the page and zoom it was left at (see [reader-resume.md](reader-resume.md)).
- Closed on another screen: that screen opens, and the papers' tabs are still in the top bar ([reader-tabs.md](reader-tabs.md)).
- A folder that no longer exists shows 全部論文. A paper that is gone, or whose PDF is not on this computer, shows a `reader-notice` that says why.
- Electron main saves the window's size, position and whether it was maximised in `window-place.json` in the user data folder when the window closes (`apps/desktop/src/main/window-place.ts`). If its title bar would be off every screen, the window opens in the middle of the main one.

## How to get to it (user POV)

Open a PDF, go to page 3, quit and start Kowhai again: the same page is on screen without a click.

## Driving it with Playwright Electron

`pnpm verify --feature last-place`. The driver uses its own profile:

1. Sets the window to 1000 x 640, opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf` and goes to page 3. Screenshot `last-place-left`.
2. Restarts: `app-root` has `data-screen="reader"`, `open-pdf-name` and `reader-page` show the paper on page 3, and the window has the same size. Screenshot `last-place-reader`.
3. Picks 未分類, closes the folder column and restarts: `library-title` shows 未分類 and there is no `folder-column`. Screenshot `last-place-library`.
4. Clicks the paper's tab: it opens on page 3.

End state that proves it: six passing checks and the three screenshots.

## Gotchas

- A driver that restarts the app with the same profile starts on the screen it closed on, not in the library.
- An address with a hash (`#/library?sample`, `#design`) wins over the saved screen. A reload with an empty hash goes to the saved screen.
- zotero/reader only starts while the reader is on screen. Leaving the reader before it is ready drops its frame, and coming back starts it again.
- The window's place is saved on close, so a crash keeps the one before.
