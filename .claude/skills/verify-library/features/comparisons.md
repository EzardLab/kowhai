# Compare papers in a table

比較表 puts papers side by side: each row is a paper, each column a question the person writes, and each cell an answer with the quote and page it came from. An agent's answers wait in their cell until a member confirms, edits or rejects them (decision 0032).

## Sub-features

- 比較表 sits under 工作 in the icon rail (`nav-comparisons`). The left column lists every table with its paper and question counts and how many answers wait (`compare-waiting`); a name and 建立 make a new one. With no table the screen explains what it is for (`compare-empty`).
- 改名 renames the table. 刪除比較表 asks 確定刪除 first and removes the table and its answers, not the papers.
- 加入論文 opens a picker (`compare-add-panel`): 全部論文 or one folder with its subfolders, a search box, a box per paper not yet in the table, 全選 and 加入（N）. 移出 on a row asks 確定移出 first, then takes that paper and its answers out; 刪除 on a question asks 確定刪除 the same way.
- 新增問題 adds a column at the end. A question's text cannot change in core (its answers were written for it), so 改寫 adds the new question as a new column at the end and removes the old one with its answers; the form says so.
- A cell shows the newest confirmed answer, `AI 原本寫：…` when a member edited it, and the quote with its page. A pending answer has a dashed agent border, 確認, 編輯 (改好並確認) and 拒絕 (ready reasons or a typed one). A quote that the check did not find on its page says so.
- Clicking a quote (`compare-quote`) opens the reader at that page of the PDF.
- 匯出 CSV and 匯出 Markdown save the confirmed answers, each with its page, through a save dialog (`KOWHAI_COMPARISON_EXPORT_FOLDER` skips the dialog). The CSV starts with a byte order mark so spreadsheet programs read the Chinese text, and a cell that starts like a formula gets a leading `'`.
- 請 AI 填表 is not here yet: it needs a `compare` job kind in core first.

## How to get to it (user POV)

Click 比較表 in the icon rail.

## Driving it with Playwright Electron

`pnpm verify --feature comparisons` runs two passes. The first launches with the two sample papers and an export folder, opens 比較表 (empty state), creates 反應器模型, adds both papers through the picker (after checking the search narrows it to one), adds two questions, rewrites the first (it moves to the end), renames the table, exports CSV and Markdown and reads both files, takes a paper out and deletes the table. The second seeds a library with a table whose paper has two pending answers, attaches the eight-page PDF, rejects one answer with a ready reason, edits and confirms the other, checks the confirmed text and `AI 原本寫`, and clicks its quote to see the sixth page's line in the reader.
