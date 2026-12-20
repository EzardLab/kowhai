# Edit a paper's details

A member fixes a paper's title, authors, year, venue, DOI or abstract from the paper's details in the library. Each detail a person changed carries a small mark; its tooltip says who changed it and when.

## Sub-features

- 全部論文 → select a paper → `paper-details-edit` ("編輯") turns the title, source line and DOI into a form (`paper-details-form`) with `paper-details-field-title`, `-authors` ("姓, 名", authors split by semicolons), `-year`, `-venue`, `-doi`, `-abstract`.
- The form checks each field the way `editPaperDetails` in `packages/core` does (title 1 to 1000 characters, a name up to 200, at most 1000 authors, year 1 to 9999, venue up to 500, a DOI like `10.1234/abcd`, abstract up to 20000) and shows the reason under the field. `paper-details-form.test.ts` checks the form and core agree.
- Enter saves (in the abstract, Shift+Enter starts a new line), Esc cancels. Only fields whose text changed are sent.
- Main (`library:edit-paper-details`, `apps/desktop/src/main/paper-details-calls.ts`) saves through `editPaperDetails` as the library's owner; `library:paper-details` reads the values and `paperDetailEdits` with member names.
- `paper-detail-mark` (with `data-detail`) sits next to each changed detail: the title, an author list, venue or year in the source line, the DOI and the abstract. Hover or focus it for `paper-detail-mark-tip`: "標題：Ezard 在 2026/12/20 14:03 改過".
- Clearing a field nobody edited keeps the imported value. Clearing a field someone edited is refused for now ("改過的欄位還不能清空回到匯入的值"): going back to the imported value needs a core write that removes the edit.
- Not shown in the sample library (`#/library?sample`).

## How to get to it (user POV)

Import a Zotero export, open 全部論文, click a paper, click 編輯, change the title, press Enter.

## Driving it with Playwright Electron

`pnpm verify --feature edit-paper-details`. The driver launches its own profile:

1. Imports `packages/importer/test/fixtures/zotero/library.json` (20 papers).
2. Selects "Deep learning": no marks. 編輯 opens the form filled with its title, authors and DOI. Screenshot `edit-details-form`.
3. Types "15 年" as the year and presses Enter: refused under the field. Screenshot `edit-details-refused`.
4. Year 2016, title "Deep learning, reviewed", DOI cleared, Enter: the form closes, the title, row and year change, the DOI stays the imported one, and only title and year carry a mark; the title mark's tooltip names who and when. Screenshot `edit-details-marked`.
5. 編輯, venue "Science", Esc: nothing saved, still two marks. Screenshot `edit-details-cancelled`.

End state that proves it: six passing checks and the four screenshots.

## Gotchas

- The details update only after main's library change event reaches the renderer, so wait for the new title rather than reading it once.
- The tooltip opens after a short hover delay.
