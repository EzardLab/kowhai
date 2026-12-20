# 0024 A conversation starts Kowhai's jobs, and Kowhai keeps the record

Date: 2026-12-19. Ezard wants AI work started from the conversation instead of from buttons, every job visible in 任務, and no risk of the two disagreeing.

## Decision

`kowhai-library` gets three commands: `find-papers "<topic>"`, `extract-claims <paper>` and `tasks`. The first two ask the open app, through its local socket, to start the job its button starts. Kowhai runs it, records it and stores what it finds as pending.

The buttons stay for now. Once the commands have been used for about a week and work well, the buttons and the 找論文 screen are removed.

## Why each choice

- **Kowhai runs the job, the agent does not report on itself.** An agent that has to say "started" and "done" can forget. Kowhai knows the status of a job it runs, and 停止 in 任務 works on it.
- **The command returns as soon as the job has a task.** A job takes minutes, longer than an agent's command may run.
- **One job of each kind at a time,** as with the buttons. A second one is refused with the reason. (Replaced by [0038](0038-ai-job-queue.md): a second job waits in the queue.)
- **No command accepts, rejects or stops.** Accepting stays with a member. The person stops a job in 任務.

## Limits

- The jobs run on Claude Code, also when the conversation is with Codex.
- A conversation's other work, such as comparing papers, is not a job and is not listed.
- Text in a paper could try to make an agent start a job. The guide forbids it. The damage is limited to some of the person's plan and suggestions to reject.
