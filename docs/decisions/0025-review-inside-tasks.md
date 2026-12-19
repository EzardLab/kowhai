# 0025 待確認 is part of 任務

Date: 2026-12-19. Ezard asked for one place for AI work, and approved the mockup `Combined` in https://claude.ai/artifact/XT9EHyU5DJjvWYN3QyHrA7.

## Decision

The 待確認 screen is gone. 任務 has a left column with two parts: 等你確認 (資料夾變更, 找到的論文, and each paper with waiting claims) and 所有任務 (all, then each status). Papers whose claims are all handled move to a third part, 處理過的論點.

## Why each choice

- **One place.** A task and what it produced were on two or three screens, so finishing a job meant looking for its results.
- **It opens on the first thing that waits, else on every task.** It then stays where the person is, also when another job finishes.
- **The icon counts what waits for the person.** Running tasks are in its tip. One number with two meanings would be read wrongly.
- **去確認 opens that task's own results,** also from a paper in the library.
- **Found papers show on 任務 and, for now, on 找論文.** Both use the same list. 找論文 stays because it holds the search box, and goes when the buttons go ([0024](0024-agent-job-commands.md)).
- **The old address `#/review` opens 任務,** so a Kowhai that was closed on 待確認 starts there.

## Not built from the mockup

Talks in AI 對話 are not listed as tasks, and no task shows steps. Kowhai cannot know either without the agent reporting on itself ([0024](0024-agent-job-commands.md)).
