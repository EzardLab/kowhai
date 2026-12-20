# Search everything

Ctrl+K (⌘K on macOS) opens one search box over the whole library. It searches as you type and groups what it finds by kind; Enter goes to the exact place.

## Sub-features

- `search-palette` (a dialog over every screen, `search-backdrop` behind it) with `search-input`. The same keys close it, and so do Esc and a click on the backdrop. The keys work on every screen and while the PDF has focus (zotero/reader's frame passes them on through `readerShortcut` in `packages/reader-bridge/src/shortcuts.ts`), but not inside an AI 對話 terminal, where Ctrl+K belongs to the shell.
- Groups, in this order, each `search-group-<kind>` with its `search-hit` rows (`data-kind`, `aria-selected`):
  - 論文 (`paper`): title, authors, DOI and tags (the CSL `keyword`). The row says which field matched.
  - 標註 (`highlight`): the highlighted text and the comment of every highlight and note the member can see (not another member's private ones).
  - 筆記 (`note`): the text of each paper's note.
  - AI 論點 (`claim`): the claim and its quote, `search-hit-badge` 已確認 or 待確認. Rejected claims are left out.
  - PDF 內文 (`pdf-text`): the text of each page of every PDF kept on this computer, up to 5 pages a paper and 50 in all.
- Each row: `search-hit-text` with the matching word marked, `search-hit-meta` with the paper and the page (第 N 頁) or field.
- Every word typed must be in the item, in any order and case.
- ↑ ↓ move the selection, Enter (or a click) goes: a paper opens in its tab; a highlight scrolls to it (the same jump as a quote in a note); a claim or a text hit goes to its page; a note opens the paper with the 筆記 side of the right panel showing.
- `search-status`: what to type at first, "正在搜尋…", "正在搜尋 PDF 內文…", "找不到「…」。", and how many papers' PDFs are not on this computer or have no text, so their text was not searched.
- Electron main does the search (`apps/desktop/src/main/search-calls.ts`). The PDF text is read once per file with the same reader as the claims job (`pdf-page-reader.ts`), one PDF at a time, and kept in memory by its hash until the app quits; a PDF that was not on this computer is tried again next time.

## How to get to it (user POV)

Press Ctrl+K anywhere (⌘K on macOS) and type.

## Driving it with Playwright Electron

`pnpm verify --feature search-everything`. The driver seeds a library with "Eight page paper" and two AI claims (one confirmed, one waiting), and opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf` so its PDF is kept:

1. Go to the library, press the keys, type "page": the groups are 論文, AI 論點, PDF 內文 in that order; the claims say 已確認 and 待確認. Screenshot `search-everything-groups`.
2. Type "sixth page": one PDF 內文 row, "Eight page paper · 第 6 頁". ↓ selects it, Enter closes the palette and the reader shows the line on page 6. Screenshot `search-everything-landed`.
3. Click the line in the PDF and press the keys: the palette opens; Esc closes it.
4. Write "Compare with the thermal loop data." in the paper's note, switch the panel back to 標註與論點, search "thermal loop": one 筆記 row; Enter shows the 筆記 side. Screenshots `search-everything-note`, `search-everything-note-open`.

End state that proves it: seven passing checks and the four screenshots.

## Gotchas

- The library part answers at once; the PDF text part answers later, the first time it has to read each PDF. The status line says which part is still running.
- Results for the previous text stay on screen until the new ones arrive, so wait for the row you expect, not for the list to change.
