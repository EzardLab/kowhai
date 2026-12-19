# Review agent claims (待確認)

The 待確認 screen (工作 in the icon rail). It lists the claims an agent pulled out of a paper, each with the page and the quote it rests on. A person confirms, edits and confirms, or rejects each one with a reason. Main writes the result through core (`verifyClaim`, `rejectClaim`) as the library owner, so it is saved and synced like any other library change.

## Sub-features

- `review-queue` on the left lists each paper with claims (`review-paper-tab`) and 資料夾變更 (`review-tab-folders`) with how many wait. In a narrow window it is a strip above the list. The icon rail shows the total in `nav-count-review`.
- `review-title` is the paper's title and `review-count` reads "N 個待確認".
- `review-cards` lists the waiting claims in page order. Each `review-claim` carries `data-state` and `data-selected` and shows `review-page` (1-based), `review-claim-text`, and right below it `review-quote` (`data-check` is the quote check) with the matched words dashed-underlined in `review-quote-exact`. `review-quote-note` says why a quote did not match. `review-open-page` ("在 PDF 裡看") opens the reader at that page.
- Each has `review-confirm`, `review-edit` (opens `review-edit-text` and `review-edit-save`) and `review-reject` (opens ready-made reasons `review-reject-quick`, which reject at once, and `review-reject-reason` with `review-reject-save`, disabled until a reason is typed).
- Keys: ↑ and ↓ select, Enter confirms, E edits, R rejects. They do nothing while typing, in the AI 對話 panel, or (Enter) on a button. After a claim is handled the next one is selected.
- Handled claims move under `review-handled` ("已處理 N 個"): an edited one shows the agent's text in `review-original`, a rejected one shows `review-reason`. When none wait, `review-finished` offers the next paper (`review-next`).
- With no claims in the library, `review-empty` explains that claims show up after an agent reads a paper.
- Data comes from main through `window.kowhai.review` (`review:list`, `review:confirm`, `review:reject`; `apps/desktop/src/main/review-calls.ts`) and refreshes on every library change.

## How to get to it (user POV)

Start Kowhai and click 待確認 under 工作 in the icon rail. Until an agent job can be started from the app, claims only exist in a library that already has them.

## Driving it with Playwright Electron

`pnpm verify --feature review`. The driver copies `apps/desktop/e2e/fixtures/review-library.kowhai` (one paper, four pending claims, two with failed quote checks; written by `apps/desktop/src/main/review-calls.test.ts`) into a fresh user data folder as `library.kowhai`, opens 待確認, takes light and dark screenshots, reads the failed quote check, confirms the first claim, edits and confirms the second, rejects the third with a reason, then restarts the app on the same folder.

End state that proves it: seven passing checks, "1 個待確認" before the restart, states `verified, verified, rejected, pending` after it with the edited text and the reason kept, and `review-pending-light.png`, `review-pending-dark.png` and `review-done.png`.

## Gotchas

- The fixture is a Yjs file, so its bytes change each time it is rewritten. The unit test compares what it decodes to, not the bytes. Run `KOWHAI_WRITE_FIXTURES=1 pnpm test apps/desktop/src/main/review-calls.test.ts` after changing the sample.
