# Quote an AI claim in a note

A claim the agent found, once a person confirmed it in 任務, can be quoted into the paper's note. The quote links back to the page the claim's source sentence is on.

## Sub-features

- Reader, right panel, 標註與論點: each confirmed claim card has `reader-claim-quote` (引用到筆記). It puts the claim at the end of the paper's note and shows the note.
- A claim still pending has no such button, because agent output is not used until a person confirms it.
- The quote in the note is a `claimQuote` node (`note-claim-quote`, a blockquote with `data-claim-id` and the 0-based `data-page`), in the agent colours. Its text is the claim (`note-claim-text`); `note-claim-jump` reads "AI 論點 · 第 N 頁 · 回到原文".
- Clicking `note-claim-jump` scrolls the PDF beside it to that page (zotero/reader `navigate` with `pageIndex`). From the note in the library it opens the reader there, or asks for the PDF when it is not on this computer, as for a highlight quote.

## How to get to it (user POV)

Have the AI read a paper, confirm a claim in 任務, open the paper, click the quote icon under the claim, then click "AI 論點 · 第 N 頁 · 回到原文".

## Driving it with Playwright Electron

`pnpm verify --feature claim-quote`. The driver writes `library.kowhai` into a fresh profile with `writeClaimLibrary` from `apps/desktop/e2e/seed-library.ts`: one paper whose file hash is `e2e/fixtures/eight-page-paper.pdf`, one confirmed claim on page 6 quoting "Quote this line from the sixth page." and one pending claim.

1. Open the PDF: both claims are listed, one of them can be quoted.
2. Quote it: the note shows it with "AI 論點 · 第 6 頁 · 回到原文". Screenshot `claim-quote-note`.
3. Click that: the source line is on screen, `reader-page` is not 1 and the note is still beside the PDF. Screenshot `claim-quote-landed`.
4. Restart and click the paper in the library: the quote is in its note. Screenshot `claim-quote-library`.

## Gotchas

- A claim jump goes to the page, not to a highlight, so the source line may sit anywhere on that page. Check that it is on screen.
- The renderer reads claims from its copy of the library; confirming and rejecting still go through main (`review-calls.ts`).
