# App shell and navigation

The window frame every screen sits in, built from the design tokens and components and the library and reader screens on the design page.

## Sub-features

- Top bar: kowhai icon, the open papers' tabs ([reader-tabs](reader-tabs.md); there is no library tab, the rail marks the current screen with `aria-current`), `app-sync-status` (a short sync state that opens the sync screen) and the platform and version (`platform`, `app-version`).
- Icon rail `app-nav` (48 px): `nav-library` (書庫), the registered screens and `nav-sync` at the bottom. The current icon has `aria-current="page"`. On the library screen the 資料夾 column has `nav-all-papers` (全部論文, with the paper count), `nav-unfiled` and the folders; see [two-column-nav](two-column-nav.md) and [zotero-folders](zotero-folders.md).
- Screens are hash routes: `#/library` (also the empty hash), `#/reader`, `#/sync`, `#design`. Unknown hashes open the library.
- Library `library-screen`: title, `library-summary`, "開啟 PDF" (`library-open-pdf`). With no papers it shows `library-empty`, the first-run start (see [first-run.md](first-run.md)); its `first-run-open-pdf` opens the file picker. With papers it shows `library-search`, the paper list and `library-no-match` when the search finds nothing, and the selected paper's details in `paper-detail`, right below its line. One paper is open at a time (`aria-expanded` on `library-row`); clicking it again closes it, and a paper near the bottom scrolls until its details show. The list (`apps/desktop/src/renderer/library/PaperTable.tsx`) has one line per paper (`library-row`, `data-paper-id`, title in `library-row-title`): title, first author with 等 when there are more, year, journal (hidden when the list is narrower than 640 px) and the person's highlight count when above 0. The column heads `library-sort-title`, `library-sort-author`, `library-sort-year`, `library-sort-venue` sort the list (`data-direction` `asc`, `desc` or `none`): titles, authors and journals start A to Z, years newest first, a second click flips the direction and a third goes back to the default, most recently added first (`library-order` says so beside the summary). The sort is kept in `localStorage` (`kowhai.library.sort`).
- Reader `reader-screen`: see [read-pdf.md](read-pdf.md). It stays mounted (hidden) on other screens, so an open PDF survives navigation.
- Sync `sync-screen`: see [sync-folder.md](sync-folder.md).
- The library shows the real papers from the library in Electron main (`window.kowhai.library.listPapers`), and reloads when papers, annotations or AI items change. If that call fails it shows `library-error`. A fresh profile has no papers, so the library opens empty. `#/library?sample` loads five placeholder papers from `apps/desktop/src/renderer/library/papers.ts`, and stays on for the session.

## How to get to it (user POV)

Start Kowhai: it opens on the empty library. Click the icons in the rail or the sync state in the top bar.

## Driving it with Playwright Electron

`pnpm verify --feature app-shell`. The driver opens `#/library`, checks the empty state, clicks its button to reach the empty reader, clicks `nav-sync`, then opens `#/library?sample`, checks a row is one line, selects the 反應器數位分身 paper, checks its details sit right below its line, clicks it again to close them, sorts by year, by title, clicks title twice more to return to the added order, and searches for 鉛. It screenshots each screen with `data-theme` set to light and then dark, and reloads on the empty hash at the end so later features start fresh.

End state that proves it: fourteen passing checks and light and dark screenshots of `library-empty`, `sync`, `library-sample` and `library-sorted-title`.

## Gotchas

- `#/library?sample` is a stand-in route like `#design`. Once papers can be imported, it goes away, together with the sample-library checks.
- The theme is set on `<html>` directly for the screenshots; the app itself follows the system theme.
