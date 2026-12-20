# AI summary card (請 AI 寫摘要)

A paper's details in 書庫, and the top of the reader's 標註與論點 panel. For a paper with a PDF, "請 AI 寫摘要" sends the PDF's text, one file per page, to `claude -p` (Read, Grep and Glob only). Claude writes up to three sentences, each with a page and a quote. Main checks each quote against the page text, leaves out sentences whose quote is not in the paper, and stores the rest as one pending summary through core. It counts only after a person confirms it.

## Sub-features

- Card root: `paper-summary` in the library, `reader-summary` in the active reader tab (`reader-summary-idle` in others). `data-state` is `none`, `running`, `pending` or `confirmed`.
- `summary-write` ("請 AI 寫摘要"). Disabled only for a paper without a PDF ("需要 PDF 才能寫摘要。" in `summary-why`); other jobs may run meanwhile ([job-queue](job-queue.md)).
- While it runs: `summary-running`, or while it waits in line `summary-queued` ("排隊中，第 N 位。…"), and `summary-cancel` ("停止" for this paper's job, through `tasks:stop`), which ends with "已停止寫摘要。".
- `summary-report` (`data-ok`): "AI 寫好摘要了，等你確認。", plus "有 N 句在原文找不到出處，已拿掉。", or why it failed (no Claude Code, no quote found, PDF without text, PDF not on this computer, timeout after 10 minutes, a bad answer).
- Waiting: `summary-text`, the 待確認 badge, `summary-confirm` (確認), `summary-edit` (編輯, then `summary-edit-text` and `summary-edit-save` "改好並確認") and `summary-reject` (拒絕, with quick reasons and `summary-reject-reason`).
- Confirmed: `summary-text` alone, with "你改寫過" when a person edited it.
- 任務: `review-tab-summaries` (AI 摘要) under 等你確認 opens `waiting-summaries`, one `waiting-summary` per waiting summary with the same buttons; `waiting-summaries-empty` when none wait. Waiting summaries count in `nav-count-tasks`.
- Main: `window.kowhai.summaries` (`summaries:write`, `running`, `waiting`, `confirm`, `reject`; `apps/desktop/src/main/summary-calls.ts`), which runs `runSummaryJob` from `@kowhai/agent-runner`. Agents: `jobs:summarize`.

## How to get to it (user POV)

Start Kowhai with Claude Code installed and signed in, open a PDF. In the reader's right panel, press 請 AI 寫摘要. A real run takes a minute or two.

## Driving it with Playwright Electron

`pnpm verify --feature summary-card`. The driver writes a `claude` shim that runs `packages/agent-runner/test/fake-claude.mjs` in replay mode with `packages/agent-runner/test/fixtures/summary/eight-page/stream.jsonl` (three sentences whose quotes are on pages 1, 2 and 6 of `apps/desktop/e2e/fixtures/eight-page-paper.pdf`), opens that PDF, asks for a summary in the reader, edits and confirms it in 任務, and checks it in 書庫.

End state that proves it: six passing checks, and `summary-card-reader-ready.png`, `summary-card-reader-pending.png`, `summary-card-tasks.png` and `summary-card-library-confirmed.png`.

## Gotchas

- The replayed answer is the same whatever the PDF, so its quotes are written for the eight-page fixture only.
- The shim is a `.cmd` file on Windows, like the agent self-test.
