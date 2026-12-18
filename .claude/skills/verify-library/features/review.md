# Review agent claims (待確認)

The 待確認 screen (工作 in the icon rail). It lists the claims an agent pulled out of a paper, each with the page and the quote it rests on. A person confirms, edits and confirms, or rejects each one with a reason. Main writes the result through core (`verifyClaim`, `rejectClaim`) as the library owner, so it is saved and synced like any other library change.

## Sub-features

- `review-title` is the paper's title; with claims on more than one paper, `review-paper-tab` buttons switch papers. `review-count` reads "N 個待確認" and `review-progress` fills as claims are handled.
- Each `review-claim` card carries `data-state` (`pending`, `verified`, `rejected`) and shows the 1-based page, `review-claim-text` and a review badge. A quote that core's quote check did not match on its page gets the 引文不符 tag `review-quote-flag`.
- Pending cards have `review-confirm`, `review-edit` (opens `review-edit-text` and `review-edit-save`) and `review-reject` (opens `review-reject-reason` and `review-reject-save`, disabled until a reason is typed).
- A confirmed card that was edited shows the agent's text in `review-original`; a rejected card shows `review-reason`.
- Clicking a card shows its quote in the right panel, `review-quote` (`data-check` is the quote check), with the matched words dashed-underlined in `review-quote-exact` and `review-quote-note` when the check failed.
- With no claims in the library, `review-empty` explains that claims show up after an agent reads a paper.
- Data comes from main through `window.kowhai.review` (`review:list`, `review:confirm`, `review:reject`; `apps/desktop/src/main/review-calls.ts`) and refreshes on every library change.

## How to get to it (user POV)

Start Kowhai and click 待確認 under 工作 in the icon rail. Until an agent job can be started from the app, claims only exist in a library that already has them.

## Driving it with Playwright Electron

`pnpm verify --feature review`. The driver copies `apps/desktop/e2e/fixtures/review-library.kowhai` (one paper, four pending claims, two with failed quote checks; written by `apps/desktop/src/main/review-calls.test.ts`) into a fresh user data folder as `library.kowhai`, opens 待確認, takes light and dark screenshots, opens the third card's quote, confirms the first claim, edits and confirms the second, rejects the third with a reason, then restarts the app on the same folder.

End state that proves it: seven passing checks, "1 個待確認" before the restart, states `verified, verified, rejected, pending` after it with the edited text and the reason kept, and `review-pending-light.png`, `review-pending-dark.png` and `review-done.png`.

## Gotchas

- The fixture is a Yjs file, so its bytes change each time it is rewritten. The unit test compares what it decodes to, not the bytes. Run `KOWHAI_WRITE_FIXTURES=1 pnpm test apps/desktop/src/main/review-calls.test.ts` after changing the sample.
