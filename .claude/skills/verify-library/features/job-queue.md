# Run several AI jobs at once (AI 工作佇列)

Every AI job (找論文, 找相關論文, 請 AI 擷取論點, 請 AI 寫摘要, and `kowhai-library find-papers` / `extract-claims` / `summarize` from AI 對話) goes through one queue in Electron main, `apps/desktop/src/main/job-scheduler.ts`. Up to `maxRunningJobs` (3) `claude -p` jobs run at once; the rest wait in order instead of being refused. Decision: `docs/decisions/0038-ai-job-queue.md`.

## Sub-features

- Starting a job while others run never turns a button off. The button's place shows this job's own state: `find-running` rows on 找論文 (`data-state` `running` or `queued`), `paper-claims-running` / `paper-claims-queued` and `paper-related-running` / `paper-related-queued` and `summary-running` / `summary-queued` in a paper's details.
- A queued job reads "排隊中，第 N 位。前面的 AI 工作結束後就會開始。" there and in 任務 (`task-item` with `data-state="queued"`, time "HH:MM 加入佇列"). 正在進行 lists running jobs, then queued ones by place. The rail tip adds "N 個排隊中".
- At most `maxQueuedJobs` (10) jobs wait. Past that a new job is refused, by the buttons and the agent commands alike, with "AI 工作的佇列已滿（N 個在排隊）。請等前面的完成，或到「任務」停止一些。" (it shows as the button's report, or after "Not started." for the agent).
- 任務 has `tasks-stop-all` (全部停止) while any job is queued or running. It asks first (`tasks-stop-all-ask`: "要停止全部 N 個 AI 工作嗎？…", `tasks-stop-all-confirm`, `tasks-stop-all-cancel`), then stops every queued and running job (`tasks:stop-all`).
- Each job has its own 停止 (`find-cancel`, `paper-claims-cancel`, `paper-related-cancel`, `task-stop`), sent as `tasks:stop` with the job's id. Stopping a queued job removes it before it starts; stopping a running job ends it as 已停止 and the first queued job starts.
- The same topic (any case or spacing), the same paper's claims or the same paper's related search asked twice returns the job already on its way, so it does not run twice.
- Results are the same as before: everything the AI proposes waits for a person.
- The agent command answers "Queued, number N in line …" instead of "Not started."

## How to get to it (user POV)

Start four 找論文 searches in a row on different topics. Three run; the fourth shows 排隊中，第 1 位. Stop one in 任務 and the queued one starts.

## Driving it with Playwright Electron

`pnpm verify --feature job-queue`. The driver points `KOWHAI_CLAUDE_PATH` at `packages/agent-runner/test/fake-claude.mjs` in `hang` mode, starts two searches back to back (both run), then two more (the fourth queues), checks 任務 and the rail tip, stops one running search and checks that only it stopped and the queued one started, then uses 全部停止.

End state that proves it: seven passing checks and `job-queue-find.png`, `job-queue-tasks-light.png`, `job-queue-tasks-dark.png`, `job-queue-moved-up.png`, `job-queue-stop-all-ask.png`. The queue cap is covered by `job-scheduler.test.ts` and `agent-job-calls.test.ts`.

## Gotchas

- A queued job is not in the library yet, so its id is the queue's own (`queued-N`); once it starts, 任務 shows the library job instead. `tasks:stop` takes either id.
- The queue lives in memory. Quitting first drops queued jobs, stops running ones and refuses new ones (waiting up to 3 s for them to end), before the agent socket and the library close.
