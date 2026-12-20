# Find papers related to one paper (找相關論文)

The library screen, in the details below a picked paper's line, under "相關論文". "找相關論文" runs the find-papers job (decision 0015) seeded with this paper: its title, authors, year, DOI or arXiv id, and its abstract or the first page of its stored PDF. The agent is asked for earlier work the paper builds on, later work that builds on it, and close competitors. The job shows in 任務 as "相關論文：<title>", and the papers it found wait under 找到的論文 as 待確認, each saying which paper it came from.

## Sub-features

- `paper-find-related` ("找相關論文"). Disabled while another paper's related search runs, with "AI 正在找另一篇論文的相關論文，請等它完成。" in `paper-related-why`. While a topic search from 找論文 runs, pressing it reports "已經在找論文了，請等它完成或先停止。".
- While it runs: `paper-related-running` ("AI 正在找相關論文…") and `paper-related-cancel` ("停止").
- `paper-related-report` (`data-ok`): "AI 找到 N 篇相關論文：M 篇新的等你在「任務」確認，K 篇已在書庫。", "AI 沒有找到相關論文。", or why it failed. Found papers already in the library are listed under it as `paper-related-in-library` rows with a 已在書庫 badge.
- In 任務, 找到的論文: `find-candidate-source` ("與「<title>」相關") on each card from a related search, and `find-candidate-in-library` (已在書庫) on a waiting card that the importer's duplicate check matches to a library paper.
- Data comes from main through `window.kowhai.findPapers.related(paperId)` (`find-papers:related`, `apps/desktop/src/main/related-papers-calls.ts`), which builds the seed and calls `FindPapersService.startRelated`.

## How to get to it (user POV)

Start Kowhai with Claude Code installed and signed in, open 書庫, click a paper, then press 找相關論文. A real run takes a few minutes and searches the web.

## Driving it with Playwright Electron

`pnpm verify --feature related-papers`. The driver writes a library with one paper, "Sensor validation for reactor monitoring" (DOI `10.5555/kowhai.synthetic.3`, with an abstract), through `writeRelatedLibrary` in `apps/desktop/e2e/seed-library.ts`, and a `claude` shim that replays `packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl`. doi.org answers come from `apps/desktop/e2e/fixtures/find-papers-lookup.json` through `KOWHAI_LOOKUP_RECORDINGS`, so nothing reaches the network.

End state that proves it: seven passing checks, the report "AI 找到 7 篇相關論文：2 篇新的等你在「任務」確認，1 篇已在書庫。", one 已在書庫 row naming the source paper (the synthetic stream lists it), two cards in 任務 each saying "與「Sensor validation for reactor monitoring」相關", the task "相關論文：Sensor validation for reactor monitoring", and `related-papers-ready.png`, `related-papers-report-light.png`, `related-papers-report-dark.png`, `related-papers-tasks.png` and `related-papers-task.png`.

## Gotchas

- The replayed stream is the topic search's, so the prompt is checked through `FAKE_CLAUDE_SEEN_FILE`, not through what comes back.
- One search runs at a time: a topic search on 找論文 and a related search share the lock and the 停止.
