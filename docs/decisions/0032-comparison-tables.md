# 0032 Comparison tables: papers by questions, filled by an agent, confirmed by a member

Date: 2026-12-20. Phase 1 #1, the data model lane. A literature review compares papers on the same few points (method, dataset, result). The next UI wave shows that as a table: rows are papers, columns are questions a person writes, and an agent fills the cells from the PDFs.

## Decision

Two new maps in the library document.

**`comparisons`**, one entry per table: `id`, `name` (1 to 200 characters), `createdBy`, `createdAt`, one field `paper:<paperId>` per row holding its order, and one field `question:<questionId>` per column holding `{ text, addedBy, addedAt, order }` (text 1 to 500 characters). Read back as `Comparison`: the fields plus `paperIds` and `questions` in order (order, then id).

| Function | Does |
|---|---|
| `createComparison(library, by, { name, paperIds?, questions? })` | makes a table with rows and columns in the given order |
| `renameComparison`, `removeComparison` | removing a table removes its cells |
| `addComparisonPapers`, `removeComparisonPapers` | rows; taking a paper out removes its cells in that table |
| `addComparisonQuestion(library, by, id, text)`, `removeComparisonQuestion` | columns; removing a question removes its cells. A question's text cannot change: its answers were written for the old text. Remove it and add a new one |
| `getComparison`, `listComparisons` | read, sorted by time then id |

**`comparisonCells`**, the agent's answers, built exactly like claims (0009, 0010): `id`, `comparisonId`, `paperId`, `questionId`, `jobId`, `text` (1 to 2000 characters), `page`, `quote` (W3C TextQuoteSelector), optional `quoteCheck` (the agent runner's quote check, as for claims), `proposedAt`, `review`.

| Function | Does |
|---|---|
| `proposeComparisonCells(library, { jobId, comparisonId, cells })` | stores pending cells, all or none: refuses a missing or finished job, a missing table, a paper that is not a row, a question that is not a column, or bad text or quote, writing nothing; returns `ComparisonCell<"pending">[]` |
| `verifyComparisonCell(library, cell, member, edit?)` | takes only a pending cell; an edited answer keeps the agent's as `originalText`; returns `ComparisonCell<"verified">` |
| `rejectComparisonCell(library, cell, member, reason)` | takes only a pending cell, needs a reason |
| `getComparisonCell`, `listComparisonCells({ comparisonId?, paperId?, questionId?, state? })`, `isPendingComparisonCell` | read |
| `comparisonAnswer(library, comparisonId, paperId, questionId)` | what the cell shows: the most recently confirmed answer, or none |

An agent fills cells in a `compare` job (`jobKinds`), one per paper, with the table's name as its `topic`; 任務 shows it as 填比較表 and counts its answers as 格答案 (`apps/desktop/src/shared/tasks.ts`, `apps/desktop/src/renderer/tasks/tasks-view.ts`). The kind came in its own small pull request with the comparison table screen; before it, and still for older libraries, cells can name a job of any kind. Removing a paper removes its rows and cells in every table. New errors: `comparison-not-found`, `question-not-found`, `cell-not-found`.

## Why each choice

- **Cells are claims with a place.** Each answer needs the same proof as a claim (a quote and its page, checked against the PDF) and the same rule: agent output is pending until a member confirms it (0007). Reusing the review code keeps one rule, enforced by the same types and tests.
- **One field per row and per column.** Two devices that add different papers or questions to one table both keep them, the rule from 0009. Rows and columns carry an order number, so they show in the order the person gave, the same on every device; two added at once on two devices tie and fall back to id order.
- **Every proposal is kept; the cell shows the newest confirmed one.** A second agent run never overwrites a confirmed answer, and rejected answers stay for later agent work, as with claims.
- **Cells whose row, column or table is gone are not shown.** One device may remove a question while another, offline, receives answers for it. After they sync those answers are hidden, not lost: restoring a version that has the question shows them again.
- **A question's text is fixed.** Changing it would leave confirmed answers that answer a different question.

## What was tested

`packages/core/src/library/comparisons.test.ts`: rows and columns in order, rename, adding and removing rows and columns with their cells, refused input writes nothing, removing a paper, two devices changing one table at once, pending cells with quote and page, confirm with edit, reject, a review happens once, a batch with one bad cell writes nothing, the newest confirmed answer, cells hidden after a column goes on another device and shown again after a restore. `review-types.test.ts`: only `verifyComparisonCell` returns a verified cell. `library.property.test.ts`: tables, questions and cells with their reviews join the three-device merge and restore tests, and 200 runs without `verifyComparisonCell` never give a verified cell.
