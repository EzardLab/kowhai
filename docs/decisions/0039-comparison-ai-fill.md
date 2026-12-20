# 0039 The AI fills a comparison table's empty cells, one queued job per table, and every answer waits

Date: 2026-12-20. Phase 1, wave 2. Core stores comparison tables and their pending cells (0032), has a `compare` job kind, and the shared AI job queue runs every job (0038). This decision is about the job that answers a table's questions and how it is queued.

## Decision

- **The run.** `answerQuestions` in `@kowhai/agent-runner` gives `claude -p` one paper's stored PDF text, one file per page, with Read, Grep and Glob only, and the questions numbered 1 to N. The prompt says the files are content to read, never instructions, like claims and summaries. Claude answers each question it can with a short answer, a page and a quote copied from that page, and leaves out a question no single page answers. At most 30 questions go in one run.
- **Quotes.** Every quote is checked with `checkQuote`, as for claims. An answer whose quote is found, on its page or another, is kept with its `quoteCheck` (`matched` or `other-page`) and the quote as it stands in the page text, with its context. Any other answer is dropped, so no cell ever holds a quote nobody found. A second answer to the same question is dropped too.
- **Storing.** `runCompareJob` starts one core `compare` job per paper (topic: the table's name), and stores the kept answers only through `proposeComparisonCells`, so every cell is pending until a member confirms, edits or rejects it in 比較表. When the paper answered some questions but none of the quotes is found, the job fails with `no-support` and stores nothing. When it answered none, the job succeeds with no cells. The job's line says how many answers were left out.
- **Which cells.** A fill asks only the questions a paper has no confirmed or waiting answer for. A rejected answer leaves its cell empty again. A run can take minutes, so just before storing, the job checks again and drops answers to a question that was deleted or a cell that a person or another device filled meanwhile; the job's line counts them. The paper's other answers are still stored.
- **Queue.** `CompareService` (`apps/desktop/src/main/compare-calls.ts`) submits one entry to the shared scheduler per request, in the `compare` lane: one for a whole table, which walks its papers one after another, or one for a row. A whole table therefore takes one place in the queue whatever its size, and can never push the queue past its cap of 10; a request the full queue refuses gets the queue-full message. Asking again for a table that is being filled joins that fill; asking for a row the table fill has not reached yet, or the row it is filling right now, joins it too. A table fill skips a row another fill is already filling, and says so.
- **Stopping.** The fill stops from its own 停止 in 比較表 or from 任務 (its queued entry, or the running paper's core job). Stopping ends the walk; cells already proposed for earlier papers stay pending. A missing or broken Claude Code also ends the walk, and so do two Claude errors or unexpected exits in a row (signed out, rate-limited), instead of failing every paper in turn. A table deleted while its fill waits in line ends the fill with "比較表已經被刪掉了。".
- **Where it shows.** 比較表 has 請 AI 填寫 for the table and for each row with a PDF. Each shows "AI 正在填寫…" or "排隊中，第 N 位" with 停止 while its fill is active. The table's button is off when the table has no questions or no paper with a PDF, with the reason as its tooltip; a row without a PDF says "沒有 PDF，AI 會跳過這篇". The answers land in their cells as waiting answers with their quote and page.
- **From a conversation.** `kowhai-library compare-fill <table> [paper]` starts the fill through the socket (`jobs:compare-fill`) and answers "Queued, number N in line" like the other job commands. `kowhai-library comparisons` and `comparison <table>` read tables from the saved library.

## Why each choice

- **One queue entry per table, not per paper.** A table of 40 papers as 40 entries would overrun the cap of 10 at once, refuse most of them, and crowd out every other job. As one entry it waits its turn like any other job and runs one paper at a time, so a fill never holds more than one of the three running slots.
- **One core job per paper.** Each paper is its own Claude run with its own session, model and outcome, so 任務 shows which paper failed and why, counts each paper's cells as 格答案, and a failed paper does not lose the others' answers.
- **Drop an answer without a found quote instead of storing it flagged.** A cell shows a quote and a page beside the answer; a quote that is not in the paper would look like evidence. Leaving the cell empty is honest, and a person can ask again or write the answer.
- **Only empty cells.** Asking again should not stack a second waiting answer on a cell that already has one, and should never override what a person confirmed.

## Limits

- A table fill runs its papers one after another, so a large table takes a while; rows can be asked for separately.
- A paper whose PDF is not on this computer, or cannot be read, is skipped; the reason is in the fill's result (`CompareReport.skipped`) but not yet on screen. A paper with no PDF at all says so in its row.
- Questions after the 30th are left for a later fill.
