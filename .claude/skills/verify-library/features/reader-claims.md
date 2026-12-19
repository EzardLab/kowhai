# See the AI's claims in the reader

When a paper is open in 閱讀器, the claims the AI proposed for it are underlined in the PDF and listed in the reader's sidebar and in the 標註 panel.

## Sub-features

- In the PDF: a green underline on the claim's source words, lighter while it waits. It is a read-only zotero/reader mark by "AI" whose comment is the claim, with "待確認：" in front until a person confirms it.
- In the panel, under 標註: "AI 論點 · N" (`reader-claim-count`) and one `reader-claim` card per claim (`data-state`, `data-marked`). Hidden when the paper has no claims. Rejected claims are left out everywhere.
- `reader-claim-go` (前往) selects the mark, or goes to the claim's page when it has none.
- A claim whose words can't be found in the PDF has no mark and says "引文不符".
- A waiting claim has 確認 (`reader-claim-confirm`), 編輯 (`reader-claim-edit`, then `reader-claim-edit-text` and `reader-claim-edit-save`) and 退回 (`reader-claim-reject`, then `reader-claim-reject-quick` or `reader-claim-reject-reason` and `reader-claim-reject-save`). A confirmed claim stays in the list and gets 引用到筆記; a rejected one leaves it. A failure shows on the card (`reader-claim-error`).
- 任務 and the reader change the same claims, so handling one in either place updates the other.

## How to get to it (user POV)

Have the AI read a paper (請 AI 擷取論點), then open that paper in 閱讀器.

## Driving it with Playwright Electron

`pnpm verify --feature reader-claims`. The driver seeds one paper with a confirmed claim on page 6, a waiting one on page 1 and two whose words are not in the PDF, opens the PDF, presses 前往 on the page 6 claim, then confirms one waiting claim, edits and confirms another, and rejects the last.

End state that proves it: nine passing checks and the screenshots `reader-claims-listed`, `reader-claims-selected`, `reader-claims-editing` and `reader-claims-reviewed`.

## Gotchas

- Marks are placed from the PDF's text each time it opens (`packages/reader-bridge/src/claim-marks.ts`). They are never saved as annotations, so `annotation-event` does not count them.
