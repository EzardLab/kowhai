# Quote an AI claim in a note

A claim the agent found, once a person confirmed it in 待確認, can be quoted into the paper's note. The quote links back to the page the claim's source sentence is on.

## Sub-features

- 筆記, right panel, part "AI 論點" (`note-claims`): one `note-claim` per confirmed claim of this paper (agent mark "AI", 第 N 頁, the claim, "原文：" and the source sentence), with `note-quote-claim` "引用到筆記". `note-claim-count` counts them. With none, `note-claims-empty` explains where they come from.
- Claims still pending are not offered; `note-claims-waiting` says how many wait in 待確認. Rejected claims are left out.
- The quote in the note is a `claimQuote` node (`note-claim-quote`, a blockquote with `data-claim-id` and the 0-based `data-page`), in the agent colours. Its text is the claim (`note-claim-text`); `note-claim-jump` reads "AI 論點 · 第 N 頁 · 回到原文".
- Clicking `note-claim-jump` opens the reader at that page (zotero/reader `navigate` with `pageIndex`). With the paper's PDF not open, `reader-jump` asks for it, as for a highlight quote.

## How to get to it (user POV)

Have the AI read a paper, confirm a claim in 待確認, open 筆記, pick the paper, click "引用到筆記" under the claim, then click "AI 論點 · 第 N 頁 · 回到原文".

## Driving it with Playwright Electron

`pnpm verify --feature claim-quote`. The driver writes `library.kowhai` into a fresh profile with `writeClaimLibrary` from `apps/desktop/e2e/seed-library.ts`: one paper whose file hash is `e2e/fixtures/eight-page-paper.pdf`, one confirmed claim on page 6 quoting "Quote this line from the sixth page." and one pending claim.

1. Open 筆記 and the paper: one claim listed, "還有 1 則論點" waiting.
2. Quote the claim: the note shows it with "AI 論點 · 第 6 頁 · 回到原文". Screenshot `claim-quote-note`.
3. Click it: the reader asks for "Eight page paper" 第 6 頁. Screenshot `claim-quote-ask`.
4. Open the PDF: the source line is on screen, `reader-page` is not 1 and the bar is gone. Screenshot `claim-quote-landed`.
5. Restart: the quote is still in the note.

End state that proves it: six passing checks and the three screenshots.

## Gotchas

- A claim jump goes to the page, not to a highlight, so the source line may sit anywhere on that page. Check that it is on screen.
- The renderer reads claims from its copy of the library; confirming and rejecting still go through main (`review-calls.ts`).
