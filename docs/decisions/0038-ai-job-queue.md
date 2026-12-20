# 0038 One queue for every AI job

Date: 2026-12-20. Several AI 對話 tabs can run at once, and each may start a job with `kowhai-library find-papers`, `extract-claims` or `summarize` (decision 0024). Until now each job kind ran one at a time and refused a second one ("已經在找論文了…", "AI 正在擷取另一篇論文的論點…", "AI 正在寫另一篇論文的摘要…"), so the second conversation's job was lost, and a person could not ask for two papers' claims in a row. The AI summary (decision 0036) had the same pattern, and comparison tables are about to add another kind.

## Decision

Every AI job goes through one `JobScheduler` in Electron main (`apps/desktop/src/main/job-scheduler.ts`).

- **At most `maxRunningJobs` (3) `claude -p` jobs run at once, of any kind.** The number is one constant in that file.
- **The rest wait in a first-in, first-out queue instead of being refused.** The agent command answers "Queued, number N in line"; 任務 and the button that started the job show 排隊中 and the place.
- **At most `maxQueuedJobs` (10) jobs wait, in total.** Past that a new job is refused, for the buttons and the agent commands alike: "AI 工作的佇列已滿（N 個在排隊）。請等前面的完成，或到「任務」停止一些。"
- **任務 has 全部停止,** with a confirm step, which drops every queued job and stops every running one (`tasks:stop-all`).
- **Each job has its own 停止,** queued or running (`tasks:stop` with the job's id). Stopping a running job frees its slot for the first queued one; a job that fails or throws frees its slot too.
- **The same target never runs twice.** Each job kind has a lane with a key (a topic, ignoring case; `related:<paper>`; a paper's id for claims and for summaries). Asking for a key already queued or running returns that job.
- **Results do not change.** The jobs are the same `runFindPapersJob`, `runClaimsJob` and `runSummaryJob`, and what they propose waits for a person.
- **A queued job lives only in main's memory.** It becomes a library `Job` when it starts, as before, so `packages/core` does not change.
- **Quitting stops the jobs first.** The first quit step drops the queue, stops what runs and refuses new jobs, and waits up to 3 s for running jobs to record their end, before the agent socket and the library close. Nothing new starts against a closing library.
- **A job being stopped is not joined.** A new ask for its target starts a new job.

This replaces "one search at a time" in decision 0015 and "one job of each kind at a time" in decision 0024.

## Why each choice

- **Three, not one per kind.** Each `claude -p` uses the person's Claude plan and some memory; three keeps the machine and the plan usable while two conversations and a button can all make progress. One limit across kinds is simpler to explain than one per kind, and new kinds (summaries, comparison tables) need no limit of their own.
- **Queue, not refuse.** An agent cannot wait for a slot itself and a person should not have to retry. The queue keeps the order people asked in.
- **But not without end.** An agent in a loop could otherwise queue hundreds of `claude -p` runs on the person's plan. Ten waiting jobs is more than a person asks for in one sitting, and a refusal that says how many wait tells the agent to stop. 全部停止 ends a runaway in one step.
- **Return the existing job for the same target.** Two conversations asking for the same paper's claims would otherwise spend the plan twice and propose every claim twice.
- **No queued status in core.** A queued job has not done anything a collaborator needs to see, and another computer cannot run it. Keeping it out of the shared library avoids a core change and a job record that would read 沒有完成 forever after a quit.

## How a new job kind joins

Take the shared scheduler (`AgentJobs.scheduler` in `main/index.ts`), make a lane with `scheduler.lane<Report>()`, and `submit` a request with its `kind`, `key`, `subject`, optional `paperId`, a `run(signal, onJobStarted)` that calls the job with the signal and reports the library job id, and a `stopped()` report for a job stopped before it started, and a `refused(message)` report for a job the full queue or a quit turns away. 任務 lists it with no further change.

## Limits

- A queued job's id (`queued-N`) differs from the library job id it gets when it starts. `tasks:stop` takes either.
- A stopped queued job leaves no record in 任務, since it never started.
- The queue is per app: another computer's jobs are not counted.
