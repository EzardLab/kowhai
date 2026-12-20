# AI fill of a comparison table (請 AI 填寫)

The 比較表 screen. 請 AI 填寫 asks Claude to answer a table's questions for each paper with a PDF, from the stored PDF's text, one file per page, with Read, Grep and Glob only. Every answer comes with a page and a quote; main checks the quote against the page text and drops answers whose quote is not in the paper. The rest land in their cells as waiting answers, which count only after a person confirms them (decision 0039).

## Sub-features

- `compare-fill`: 請 AI 填寫 in the table's toolbar. Fills every empty cell (no confirmed or waiting answer) of every paper with a PDF. Disabled, with the reason as its tooltip, when the table has no questions or no paper has a PDF.
- `compare-row-fill`: 請 AI 填寫 in a row's paper cell, for that row only. A row without a PDF shows `compare-row-no-pdf` ("沒有 PDF，AI 會跳過這篇") instead.
- While a fill runs or waits in the shared queue: `compare-fill-state` / `compare-row-fill-state` (`data-state` `running` or `queued`) with `-status` ("AI 正在填寫…" or "排隊中，第 N 位") and `-stop` (停止, through `tasks:stop`).
- `compare-notice` after asking: "AI 開始填寫了。…" or "已排隊，第 N 位。…", or why it did not start (queue full, no empty cell, no PDF, no questions).
- Results: `compare-pending` in the cells, with `compare-confirm`, `compare-edit`, `compare-reject` and `compare-quote` ([comparisons](comparisons.md)).
- 任務: each paper is one `task-item` with `data-kind="compare"` (填比較表), subject the table's name, results counted as 格答案, stoppable with `task-stop`.
- Main: `window.kowhai.comparisons.fill` and `.filling` (`comparisons:fill`, `comparisons:filling`; `apps/desktop/src/main/compare-calls.ts`). Agents: `jobs:compare-fill`, `comparisons:list`.

## How to get to it (user POV)

With Claude Code installed and signed in, open 比較表, pick a table with papers that have PDFs and at least one question, press 請 AI 填寫. A real run takes a minute or two per paper.

## Driving it with Playwright Electron

`pnpm verify --feature compare-fill`. The driver seeds a library (through `apps/desktop/e2e/seed-comparison.ts`) with a table "頁面比較" of two questions, the eight-page fixture paper and a paper with no PDF, opens the PDF so its file is stored, and writes a `claude` shim that replays `packages/agent-runner/test/fixtures/compare/eight-page/stream.jsonl` (answers quoting pages 1 and 6 of `apps/desktop/e2e/fixtures/eight-page-paper.pdf`). It presses 請 AI 填寫, waits for two waiting cells, confirms the one quoting page 6, asks again (no empty cell), and checks 任務.

End state that proves it: six passing checks, and `compare-fill-ready.png`, `compare-fill-pending.png`, `compare-fill-confirmed.png` and `compare-fill-tasks.png`.

## Gotchas

- The replayed answer is the same whatever the PDF, so its quotes fit the eight-page fixture only.
- The fake run is quick, so the running state may be gone before a screenshot; the unit tests in `compare-calls.test.ts` cover joining, the queue cap and stopping.
