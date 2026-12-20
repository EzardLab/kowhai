# Edit a paper's details

A member fixes a paper's title, authors, year, venue, DOI or abstract from the paper's details in the library. Each detail a person changed carries a small mark; its tooltip says who changed it and when.

## Sub-features

- 全部論文 → select a paper → `paper-details-edit` ("編輯") turns the title, source line and DOI into a form (`paper-details-form`) with `paper-details-field-title`, `-authors` ("姓, 名", authors split by semicolons), `-year`, `-venue`, `-doi`, `-abstract`.
- The form checks each field the way `editPaperDetails` in `packages/core` does (title 1 to 1000 characters, a name up to 200, at most 1000 authors, year 1 to 9999, venue up to 500, a DOI like `10.1234/abcd`, abstract up to 20000) and shows the reason under the field. `paper-details-form.test.ts` checks the form and core agree.
- Enter saves (in the abstract, Shift+Enter starts a new line), Esc cancels. Only fields whose text changed are sent.
- Main (`library:edit-paper-details`, `apps/desktop/src/main/paper-details-calls.ts`) saves through `editPaperDetails` as the library's owner; `library:paper-details` reads the values and `paperDetailEdits` with member names.
- `paper-detail-mark` (with `data-detail`) sits next to each changed detail: the title, an author list, venue or year in the source line, the DOI and the abstract. Hover or focus it for `paper-detail-mark-tip`: "標題：Ezard 在 2026/12/20 14:03 改過".
- Clearing a field someone edited (`paperDetailEdits` has it) goes back to the imported value: the form sends it in `reset` with the edit, and main calls `resetPaperDetails` from `packages/core` before `editPaperDetails`, so the imported value shows again with no mark (decision 0029).
- Clearing a field nobody edited clears that detail: year, venue, DOI and abstract are sent as empty (null), authors as an empty list. A cleared detail is listed in `paper-detail-cleared` ("DOI已清空") with its mark. The title cannot be empty: clearing an unedited title shows "標題不能空白" under the field and the form stays open.
- If main finds no such paper (removed, for example on another device), `paper-details-missing` says so next to the disabled 編輯.
- Authors are only re-read when the authors field changed, and a name the paper already had is kept as it was, so a literal name with a comma or semicolon ("Huldra Team, Equinor") is not split.
- An imported paper can be larger than an edit may be (thousands of authors, very long names or abstract): the details still load, and only what an edit sends is limited. If the details fail to load, `paper-details-load-error` says why next to the disabled 編輯.
- Not shown in the sample library (`#/library?sample`).

## How to get to it (user POV)

Import a Zotero export, open 全部論文, click a paper, click 編輯, change the title, press Enter.

## Driving it with Playwright Electron

`pnpm verify --feature edit-paper-details`. The driver launches its own profile:

1. Imports `packages/importer/test/fixtures/zotero/library.json` (20 papers).
2. Selects "Deep learning": no marks. 編輯 opens the form filled with its title, authors and DOI. Screenshot `edit-details-form`.
3. Types "15 年" as the year and presses Enter: refused under the field. Screenshot `edit-details-refused`.
4. Year 2016, title "Deep learning, reviewed", DOI cleared, Enter: the form closes, the title, row and year change, the DOI is gone and listed as "DOI已清空", and only title, year and DOI carry a mark; the title mark's tooltip names who and when. Screenshot `edit-details-marked`.
5. 編輯, venue "Science", Esc: nothing saved, still three marks. Screenshot `edit-details-cancelled`.
6. 編輯, venue "Natur", Enter: a venue mark. 編輯, venue emptied, Enter: "Nature" is back, no venue mark, still three marks. Screenshot `edit-details-reset`.

End state that proves it: seven passing checks and the five screenshots.

## Gotchas

- The details update only after main's library change event reaches the renderer, so wait for the new title rather than reading it once.
- The tooltip opens after a short hover delay.
