# Find papers on a topic (找論文)

The 找論文 screen (工作 in the icon rail). A person writes a topic, the agent searches the web with `claude -p` (web search and fetch only), and Electron main looks each found DOI or arXiv id up through doi.org. New papers wait as cards until a person adds them to the library or rejects them with a reason. The stored metadata always comes from the lookup, never from the agent's text.

## Sub-features

- `find-topic` and `find-start` ("開始找", disabled while the box is empty, and reading "已在找這個主題" while the typed topic is already queued or running). Each topic search on its way has a `find-running` row (`data-state` `running` or `queued`, "排隊中，第 N 位。…") with its own `find-cancel` ("停止"); the report of a stopped search reads "已停止找論文。". Other searches may run meanwhile ([job-queue](job-queue.md)).
- `find-report-line` (`data-ok`), e.g. "AI 找到 7 篇，3 篇新的等你確認。", or the reason a search failed ("找不到 Claude Code。…", timeout, bad answer). `find-skipped` (folded, "這次有 N 篇沒有列入") lists the found papers that were not stored, each with why (已在書庫, 之前找過, 重複列出, 查不到資料).
- `find-count` reads "N 篇等你確認". Each `find-candidate` row (`data-state` `pending`, `verified`, `rejected`) shows the DOI or arXiv id, `find-candidate-title`, authors · journal · year from the lookup, and the agent's reason (`find-candidate-reason`, marked AI).
- Pending cards have `find-confirm` ("加入書庫", adds the paper to the library through core) and `find-reject` (opens ready-made reasons `find-reject-quick`, which reject at once, and `find-reject-reason` with `find-reject-save`, disabled until a reason is typed).
- Handled cards sit under `find-done` ("處理過的 N 篇"); a rejected card shows `find-reject-reason-shown` and still shows the agent's reason (`find-candidate-reason`).
- The icon rail shows how many wait in `nav-count-find-papers`.
- Data comes from main through `window.kowhai.findPapers` (`find-papers:start`, `running`, `candidates`, `confirm`, `reject`; `apps/desktop/src/main/find-papers-calls.ts`) and the list refreshes on every library change. 停止 goes through `window.kowhai.tasks.stop(id)` ([job-queue](job-queue.md)).

## How to get to it (user POV)

Start Kowhai with Claude Code installed and signed in, click 找論文 under 工作, write a topic and press 開始找. A real search takes a few minutes.

## Driving it with Playwright Electron

`pnpm verify --feature find-papers`. The driver writes a `claude` shim that runs `packages/agent-runner/test/fake-claude.mjs` in replay mode with the synthetic stream `packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl`, sets `KOWHAI_CLAUDE_PATH` to it and `KOWHAI_LOOKUP_RECORDINGS` to `apps/desktop/e2e/fixtures/find-papers-lookup.json` (hand-written doi.org answers), searches, takes light and dark screenshots, adds one paper, rejects another, checks the library, then restarts on the same profile.

End state that proves it: nine passing checks, "AI 找到 7 篇，3 篇新的等你確認。", "1 篇等你確認" after the review and after the restart, and `find-papers-empty.png`, `find-papers-found-light.png`, `find-papers-found-dark.png`, `find-papers-reviewed.png` and `find-papers-rejected.png` (after the restart: the rejected card with both reasons).

## Gotchas

- Without `KOWHAI_LOOKUP_RECORDINGS` main asks doi.org, and the synthetic `10.5555` DOIs are not registered, so every paper ends up "查不到資料".
- The shim is a `.cmd` file on Windows, like the agent self-test.
