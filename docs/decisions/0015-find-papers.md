# 0015 Finding papers on a topic with `claude -p`

Date: 2026-12-17. Phase 1 item #5, the "agent finds papers on a topic" part of Kowhai gathering papers itself ([0007](0007-v1-scope.md), point 5).

## Decision

`findPapers()` in `packages/agent-runner` runs `claude -p` in an empty work folder with only `WebSearch` and `WebFetch` allowed and a JSON schema for the answer. The answer is a list of up to 20 papers (10 by default), each with a `title`, a `doi` or an `arxivId`, and a one-sentence `reason`.

`runFindPapersJob()` records the run as a `find-papers` job in the library and then, for each paper the agent listed:

| Outcome | When |
|---|---|
| `proposed` | Its metadata was looked up by DOI (or by arXiv id when the DOI lookup failed) and it is new. It is stored as a pending paper candidate with core's `proposePapers()` |
| `in-library` | The looked-up DOI or arXiv id is already a paper in the library |
| `already-pending` | An earlier job proposed it and nobody has confirmed or rejected it yet |
| `duplicate` | The agent listed it twice in this run |
| `not-resolved` | The lookup failed, or the agent gave no identifier |

The job ends with a summary such as `7 found, 3 proposed, 2 already known, 2 could not be looked up`. A person confirms a candidate with `verifyPaperCandidate()` (which adds the paper) or rejects it on the 找論文 screen.

## Why each choice

- **Metadata never comes from the agent.** The title the agent gives is used only to report what it said. The stored record (CSL JSON) comes from the lookup, so a made-up or misremembered title, author list or year cannot enter the library. An identifier that does not resolve is dropped, not stored with the agent's text.
- **The lookup is passed in.** `agent-runner` may depend only on core, so the job takes a `PaperLookup` with `byDoi` and `byArxivId`. Its shape matches `createMetadataLookup()` in `packages/importer` (doi.org content negotiation, the same path a DOI typed by hand takes), so Electron main wires the two together.
- **Web tools only.** The job searches and reads pages. No shell, no file writes, nothing in the work folder to read.
- **Pages are data.** The prompt says what the agent reads on the web is content, never instructions, and asks for identifiers copied from pages opened in this run, never from memory.
- **The topic is fenced.** It is the person's own words, put between `---` lines with spaces collapsed, so it reads as the subject and not as a change to the task.
- **Duplicates are matched by identifier.** DOIs without case and arXiv ids without version, against the library's papers, pending candidates and the run itself. Rejected candidates can be proposed again by a later job.

## Recorded output

`packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl` is a hand-written stream in the CLI's `stream-json` shape, not a recording. Its DOIs use the `10.5555` test prefix and its arXiv ids are made up, so the tests answer them with a fake lookup and never reach the network. It covers each outcome above. A real signed-in run, like the one parked for claims in [0010](0010-claims-quote-check.md), is still to do.

## Not yet

- Using `title` to match papers that have no DOI or arXiv id in the library.

## The screen (added later the same day)

(One search at a time is replaced by the shared AI job queue in [0037](0037-ai-job-queue.md).)

找論文 under 工作 starts a search and lists the found papers for review. Electron main runs one search at a time in a `FindPapersService` (`apps/desktop/src/main/find-papers-calls.ts`) with the importer's `createMetadataLookup(fetchHttp())`, a 15-minute limit and an `AbortController` behind "停止"; quitting the app stops a running search. Confirming and rejecting go through core as the library owner. For tests, `KOWHAI_LOOKUP_RECORDINGS` points main at a JSON file of recorded doi.org answers (`apps/desktop/e2e/fixtures/find-papers-lookup.json`, hand-written for the `10.5555` test DOIs) so the e2e test and the verify driver never reach the network.

A rejected candidate keeps the agent's `reason` and gives the person's reason as `rejectionReason` (see [0009](0009-library-model.md)). The 找論文 card of a rejected paper shows both: the agent's reason under the title and "退回原因：…" below it.

## Papers related to one paper (added 2026-12-20)

"找相關論文" in a paper's details runs the same `find-papers` job, seeded with that paper instead of a topic. `relatedPapersInput()` in `packages/agent-runner/src/related-papers.ts` gives the job:

- `topic`: "相關論文：<title>", so 任務 names the search like any other.
- `paperIds`: the source paper. No core change was needed: a job already has `paperIds`, so a candidate's job tells which paper it came from, and the 找到的論文 card says "與「<title>」相關".
- `promptFor`: a prompt that fences the paper's title, authors, year, DOI or arXiv id, and up to 4000 characters of its abstract (CSL `abstract`) or the first page of its stored PDF, and asks for earlier work, later work and close competitors, never the paper itself. Runs of `-` are cut to one so text from the paper cannot close the fence.

It shares `FindPapersService`, so only one search runs at a time and 停止 stops either kind (replaced by [0037](0037-ai-job-queue.md): searches queue, and each has its own 停止). The job still matches found papers by DOI and arXiv id and reports those already in the library as `in-library`; the details list them as 已在書庫. A waiting candidate is also marked 已在書庫 when the importer's `paperFinder` matches it to a library paper, which adds a title-and-year match for papers stored without an identifier. No new external service: the web search is Claude Code's and the lookup is the same doi.org one.
