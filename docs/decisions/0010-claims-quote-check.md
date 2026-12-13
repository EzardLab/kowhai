# 0010 Claims from `claude -p` and checking their quotes

Date: 2026-12-13. Phase 1 item #5, first part: the quote checking and recorded test data that 0.4 left open ([0002](0002-claude-p-runner.md), [0006](0006-phase-0-review.md)).

## Decision

`extractClaims()` in `packages/agent-runner` writes a paper's text into a new work folder, one file per page (`pages/page-001.txt`, ...), runs `claude -p` there with only `Read`, `Grep` and `Glob` allowed and a JSON schema for the answer, then checks every quote against the page text and deletes the folder.

The answer is a list of claims, each with `text` (the claim in the agent's words), `page` and `quote` (copied from that page). Every claim comes back with one of four checks:

| Check | Meaning | Shown to the person as |
|---|---|---|
| `matched` | The quote is on the page the agent named. Carries the start and end of the passage in the page text, so the reader can highlight it | Quote found |
| `other-page` | The quote is in the paper, but on another page | 引文不符: wrong page |
| `not-found` | The quote is nowhere in the paper | 引文不符 |
| `too-short` | Under 12 letters after cleaning, or a piece around `...` under 4: too short to prove anything | 引文不符 |

A paper whose pages hold no text at all (a scan without a text layer) is refused as `no-text` before `claude` starts, because the agent could only make things up. Nothing is dropped: a claim whose quote fails stays in the list, flagged, for the person to judge.

## Why each choice

- **Pages as files, not one long prompt.** The agent reads only what it needs, the page number is the file name, and long papers do not hit the prompt size.
- **Read, Grep, Glob only.** The job reads text. No shell, no writing, no web.
- **The paper is data.** The prompt says the files are content and never instructions, because a paper (or a PDF someone sends) can contain text aimed at the agent.
- **What the check ignores.** Case, all spaces and line breaks, hyphens and dashes (so `tempera-\nture` matches `temperature`), soft hyphens and zero-width characters, ligatures and full-width forms (Unicode NFKC: `ﬁ` matches `fi`), curly versus straight quotes, and quote marks around the whole quote. These are the differences PDF text extraction introduces. Words, digits and other punctuation must match, so a reworded or "corrected" quote fails.
- **Ellipsis.** `...`, `…` and `[...]` split a quote into pieces that must appear in that order on one page.
- **Offsets in the original text.** The match is found in cleaned text and mapped back to the page text character by character, so #3 can turn it into an annotation anchor.
- **Structured output first, text second.** The claims are read from `structured_output`; if the CLI puts the JSON only in the result text, that is parsed instead. Both go through zod.

## Recorded output

- `packages/agent-runner/test/fixtures/claims/<name>/` holds `pages.json`, `stream.jsonl` (the CLI's stream-json lines) and `expected.json` (the check for each claim). A test replays every fixture folder through the fake claude, so CI runs the whole job without calling Claude. New folders are picked up automatically.
- The first fixture, `synthetic-loop-twin`, is a short paper written for the tests, and its stream is written by hand in the CLI's format (`"recorded": false`). It covers every check, a line-break hyphen, a ligature, curly quotes and an ellipsis.
- `src/record-claims.test.ts` records a real run. It is skipped unless `KOWHAI_RECORD_PAPER` and `KOWHAI_RECORD_OUT` are set, and writes `stream.jsonl`, `result.json` and a `report.md` table of claims and checks to the output folder. `KOWHAI_RECORD_PAPER` is a PDF, a folder of `page-NNN.txt` files, or one text file from `pdftotext`, whose pages are split on its form feeds (`splitPdfText`).

To record one paper on a computer signed in to Claude Code:

```sh
KOWHAI_RECORD_PAPER=~/papers/paper.pdf KOWHAI_RECORD_OUT=/tmp/paper-run \
  pnpm exec vitest run packages/agent-runner/src/record-claims.test.ts
```

Then read `/tmp/paper-run/report.md` and spot-check a few claims against the PDF.
- Only papers whose license allows it (for example CC BY) or synthetic papers go into the repository, because the repository is public.

## Page text from a PDF

`extractPdfPages()` reads a PDF's text one page at a time with pdf.js (`pdfjs-dist`, Apache-2.0, the same library the reader uses inside `zotero/reader`), in Electron main or Node, without a worker or fonts. It keeps the line ends the PDF reports, starts a new line when the next piece of text sits lower, and puts a space between pieces on one line that sit apart. It refuses a PDF with a password and one over 2,000 pages, and never changes the bytes it is given. `extractPageTexts()` is the same read for callers that want plain page texts and a thrown `PdfPagesFailure`; #2 import and #3 reading use it instead of their own PDF text code.

## Not yet done

- A signed-in run on 3 real papers, with Ezard spot-checking the claims and the flags. This is his step and is needed before #5 is done.
- Turning checked claims into pending items in core and the review screen: next part of #5, after #1's core types merge.
