# See every AI task and its status (任務)

The 任務 screen (工作 in the icon rail) lists every AI job kept in the library, so a person can see what runs, what finished and what went wrong, and holds everything that waits for the person. Decision: `docs/decisions/0025-review-inside-tasks.md`. Built from the mockups Ezard approved (https://claude.ai/artifact/XT9EHyU5DJjvWYN3QyHrA7).

## Sub-features

- `nav-tasks`, with `nav-count-tasks` (how many results wait) only while something waits. Its tip also says how many tasks run.
- The left column `review-queue`: 等你確認 with `review-tab-folders` (資料夾變更, [folder-suggestions](folder-suggestions.md)), `review-tab-found` (找到的論文) and a `review-paper-tab` for each paper with claims ([review](review.md)), then 所有任務. It opens on the first thing that waits, else on 全部, and stays where the person is when more arrives.
- 找到的論文 has `found-count` and the same rows as 找論文 (`find-candidate`, `find-confirm`, `find-reject`), or `found-empty`.
- `tasks-filter` (`data-filter`) under 所有任務: 全部 and each status with its count. `tasks-empty` says when there is no task, or none with that status.
- `task-group`: 正在進行 first (running, then queued by place), then 今天, 昨天 and older dates.
- `task-item` (`data-kind`, `data-state`): the status, the kind, `task-subject` (the topic, the paper's title or how many papers), `task-result` and the time.
- Statuses: `queued` 排隊中 ("排隊中，第 N 位。…", "HH:MM 加入佇列"; kept only while the app runs, and gone once stopped, since it never started), `running` 進行中, `succeeded` 已完成, `failed` 失敗 (with why), `cancelled` 已停止, `unfinished` 沒有完成 (the job has no end and does not run in this app: Kowhai closed midway, or another computer runs it).
- `tasks-stop-all` (全部停止, with a confirm step) while any job is queued or running ([job-queue](job-queue.md)).
- `task-stop` (停止) on a queued or running task stops that task only (`window.kowhai.tasks.stop(id)`, `tasks:stop`). `task-review` (去確認) while results wait opens them: 找到的論文, the paper's claims or 資料夾變更.
- Data comes from main through `window.kowhai.tasks.list` (`tasks:list`; `apps/desktop/src/main/tasks-calls.ts`) and refreshes on library changes and on `tasks:changed`, sent when the AI job queue changes ([job-queue](job-queue.md)).

## How to get to it (user POV)

Ask the AI to find papers or to extract a paper's claims, then click 任務 in the icon rail.

## Driving it with Playwright Electron

`pnpm verify --feature tasks`. The driver starts the app three times on one profile: with a fake `claude` that hangs (running, then 停止), with no `claude` (失敗), and with a replayed search (已完成). It then checks the order, a filter and 去確認.

End state that proves it: eight passing checks, and `tasks-running.png`, `tasks-all-light.png`, `tasks-all-dark.png` and `tasks-found.png`.

## Gotchas

- Sync, imports and AI 對話 talks are not jobs in the library, so they are not listed.
- 沒有完成 is covered by `apps/desktop/src/main/tasks-calls.test.ts` only.
