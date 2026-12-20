# 0031 A paper's AI summary waits for a member

Date: 2026-12-20. Phase 1 #1, the data model lane. The next UI wave shows a short summary of each paper in the library and the reader; the agent writes it, so it has to follow the rule for agent output (0007, 0010).

## Decision

A summary is agent output, stored like a claim in its own map, `paperSummaries`: `id`, `paperId`, `jobId`, `text` (trimmed, 1 to 20000 characters), `proposedAt` and `review`.

| Function | Does |
|---|---|
| `proposeSummary(library, { jobId, paperId, text })` | stores a pending summary; refuses a missing or finished job, a missing paper or empty text, writing nothing; returns `PaperSummary<"pending">` |
| `verifySummary(library, summary, member, edit?)` | takes only a pending summary; the member may change the text first, and the agent's text is kept as `originalText`; returns `PaperSummary<"verified">` |
| `rejectSummary(library, summary, member, reason)` | takes only a pending summary, needs a reason; returns `PaperSummary<"rejected">` |
| `getSummary`, `listSummaries({ paperId?, state? })`, `isPendingSummary` | read, sorted by time then id, skipping what does not read |
| `currentSummary(library, paperId)` | the paper's summary: the most recently confirmed one, or none |

The types are `PaperSummary<"pending" | "verified" | "rejected">` and `AnyPaperSummary`, built the same way as `Claim` (0009): only `verifySummary` returns a verified summary, because the verified mark is added only in `library/boundaries/reviewed.ts`. A summary goes when its paper is removed, and restoring a version brings it back.

## Why each choice

- **Exactly the claims pattern.** The review screen, the agent job calls and the socket rule (agents propose, only people review) already work this way, so the UI and main lanes add a summary with code they know, and the rules in `docs/rules.md` cover it with one more name.
- **Several summaries per paper, one shown.** A second job may write a better one. Keeping every proposal and showing the newest confirmed one means no summary is overwritten by a merge, and a rejected one stays visible to later agent work, as rejected claims do.
- **No quote or page.** A summary speaks for the whole paper; a single quote would not check it. Claims stay the way to tie a statement to a page.
- **Plain text.** Notes are where rich text lives (0012).

## Merging

Two devices proposing summaries keep both: each has its own id. Two devices reviewing the same summary differently while offline end with one of the two reviews, the same on both, as with claims (0009, known edges). Two devices confirming different summaries of one paper both stay confirmed; `currentSummary` picks the one confirmed last, the same on every device.

## What was tested

`packages/core/src/library/paper-summaries.test.ts` (scenarios, refused input writes nothing, a review happens once, removal and restore, two devices reviewing offline), `review-types.test.ts` (types), and `library.property.test.ts`: summary proposals and reviews join the three-device merge test, the restore test checks `paperSummaries`, and 200 runs without `verifySummary` never produce a verified summary.
