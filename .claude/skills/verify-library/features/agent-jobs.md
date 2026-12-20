# Start AI jobs from a conversation

An agent in AI 對話 starts Kowhai's own jobs with `kowhai-library`. Decision: `docs/decisions/0024-agent-job-commands.md`.

## Sub-features

- `find-papers "<topic>"` and `extract-claims <paper>` (an id, the start of one or a DOI) start the same jobs as the buttons and return at once with "Started, not finished.", "Queued, number N in line" when as many AI jobs run as the app allows, or "Not started." and why (no PDF, unknown paper). Asking again for the same topic or paper returns the job already on its way.
- The job shows in 任務 ([tasks](tasks.md)), where the person can stop it. What it finds waits for the person.
- `tasks` lists the latest 15 jobs, how they ended and how much waits.
- Code: `tools/library-cli/src/job-commands.ts`, `apps/desktop/src/main/agent-job-calls.ts`.

## How to get to it (user POV)

Open AI 對話, press ＋ Claude and ask it to find papers on a topic, or to list a paper's claims.

## Driving it with Playwright Electron

`pnpm verify --feature agent-jobs`. `KOWHAI_CODEX_PATH` points at the fake conversation CLI, which runs whatever follows `run `, and `KOWHAI_CLAUDE_PATH` at the fake `claude -p` in replay mode. The driver types the command in a Codex tab and watches 任務.

End state that proves it: four passing checks and `agent-jobs.png`.

## Gotchas

- Both fakes cannot sit on `KOWHAI_CLAUDE_PATH`, so the conversation is a Codex tab.
