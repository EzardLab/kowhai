# 0036 The AI writes a three-sentence summary, and each sentence must have a quote

Date: 2026-12-20. Phase 1, wave 2. Core stores summaries that wait for a member (0031). This decision is about the job that writes them and where they show.

## Decision

- **The job.** `runSummaryJob` in `@kowhai/agent-runner` starts a `summarize` job and gives `claude -p` the stored PDF's text, one file per page, with Read, Grep and Glob only, like the claims job. Claude answers with up to three sentences, each with a page and a quote copied from it. Each quote is checked with the same `checkQuote` as claims. A sentence whose quote is found, on its page or another one, is kept; any other sentence is left out. The kept sentences, joined into one paragraph, become one pending summary through `proposeSummary`. When no sentence is kept, the job fails with `no-support` and stores nothing. The job's line says how many sentences were left out.
- **Where it shows.** One card, `PaperSummaryCard`, in a paper's details in the library and at the top of the reader's 標註與論點 panel: 請 AI 寫摘要; while it runs, 停止; a waiting summary marked 待確認 with 確認, 編輯 and 拒絕; a confirmed summary as plain text. 任務 lists waiting summaries under 等你確認 (AI 摘要), and they count in the 任務 badge and in the job's results (`countOutputs`).
- **From a conversation.** `kowhai-library summary <paper>` reads a paper's summaries. `kowhai-library summarize <paper>` starts the job through the app's socket (`jobs:summarize`), as `extract-claims` does (0024).

## Why each choice

- **Drop a sentence without a quote instead of flagging it.** Core keeps no quote or page with a summary (0031), so a flag could not be shown later. Leaving the sentence out means a person never confirms a sentence nothing in the paper backs.
- **Fail when nothing is kept.** An empty or unsupported summary is worse than none: the button stays, and the reason shows.
- **One card in two places.** The library and the reader show the same summary and the same buttons, so what a person learns in one works in the other. The card reads the library through the renderer's mirror and writes only through main, like the reader's claims.
- **A separate 等你確認 entry.** A summary belongs to a paper but is not a claim; listing it next to claims would mix two kinds of review.

## Limits

- One summary job runs at a time, as with claims.
- A summary's language follows the paper's. Asking for Traditional Chinese is left for later.
