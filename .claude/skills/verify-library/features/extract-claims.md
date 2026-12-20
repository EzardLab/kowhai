# Ask the AI for a paper's claims (請 AI 擷取論點)

The library screen, in the details below a picked paper's line, under "AI 論點". For a paper with a PDF, "請 AI 擷取論點" sends the PDF's text, one file per page, to `claude -p` (Read, Grep and Glob only). Each claim comes back with its page and a quote; main checks each quote against the page text and stores the claims as pending through core. Nothing is used until a person confirms it in 任務.

## Sub-features

- `paper-extract-claims` ("請 AI 擷取論點"). Disabled only for a paper without a PDF ("需要 PDF 才能擷取論點。" in `paper-claims-why`); other papers and other jobs may run meanwhile ([job-queue](job-queue.md)).
- While it runs: `paper-claims-running` ("AI 正在讀這篇論文…"), or while it waits in line `paper-claims-queued` ("排隊中，第 N 位。…"), and `paper-claims-cancel` ("停止") for this paper's job, which ends with "已停止擷取論點。".
- `paper-claims-report` (`data-ok`): "AI 提出 N 則論點，等你在「任務」確認。", plus "其中 M 則的引文和原文對不上，請特別留意。" when quotes did not match, "AI 沒有找到有原文支持的論點。", or why it failed (no Claude Code, PDF without text, PDF not on this computer, timeout after 15 minutes, a bad answer).
- `paper-claims-review` ("去確認") opens the review screen, where the claims are cards.
- Data comes from main through `window.kowhai.claims` (`claims:extract`, `claims:running`; 停止 through `tasks:stop`; `apps/desktop/src/main/claims-calls.ts`), which reads the stored PDF, extracts page text with `readPdfPages` and runs `runClaimsJob` from `@kowhai/agent-runner`.

## How to get to it (user POV)

Start Kowhai with Claude Code installed and signed in, open 書庫, click a paper marked PDF, then press 請 AI 擷取論點. A real run takes a few minutes.

## Driving it with Playwright Electron

`pnpm verify --feature extract-claims`. The driver writes a `claude` shim that runs `packages/agent-runner/test/fake-claude.mjs` in replay mode with `packages/agent-runner/test/fixtures/claims/synthetic-loop-twin/stream.jsonl` (seven claims), opens `apps/desktop/e2e/fixtures/eight-page-paper.pdf` in the reader so it joins the library, selects it in 書庫, asks for claims and goes to 任務.

End state that proves it: five passing checks, the report "AI 提出 7 則論點…", seven `review-claim` cards and "7 個待確認", and `extract-claims-ready.png`, `extract-claims-report.png` and `extract-claims-review.png`.

## Gotchas

- The synthetic quotes are not on the eight-page PDF, so the report also says they did not match, and each row says why.
- The shim is a `.cmd` file on Windows, like the agent self-test.
