# AI conversation panel (AI 對話)

A panel on the right of every screen with one terminal per tab, each running the person's own Claude Code or Codex. Decision: `docs/decisions/0021-agent-panel.md`.

## Sub-features

- `agent-panel-toggle` ("AI 對話" in the top bar) shows and hides `agent-panel`; `agent-panel-hide` ("收起") hides it. Talks go on while it is hidden and across screens.
- `agent-panel-empty` shows first. `agent-new-claude` and `agent-new-codex` each open a tab in front.
- `agent-tab` picks a tab, `agent-tab-close` ends its agent. A second Claude tab is named "Claude 2".
- `agent-terminal` (`data-state` `starting`, `running`, `ended`, `failed`) holds the terminal in `agent-terminal-screen`. The text is in `.xterm-rows`.
- `agent-terminal-over` says why a talk is over ("對話已結束（代碼 0）。", "找不到 Codex。…"), with `agent-terminal-restart` ("重新開始").
- Ctrl+V pastes. Ctrl+C copies when text is selected and interrupts the agent otherwise.
- The agent reads the library with `kowhai-library` (decision `docs/decisions/0022-library-read-commands.md`). Main writes it to `agent-commands` and its guide `KOWHAI.md` to `agent`, both in the user data folder.
- The agent asks for folder changes with `kowhai-library new-folder`, `copy` and `move` (decision `docs/decisions/0023-agent-folder-changes.md`). They wait in 任務, 資料夾變更.
- The agent asks to delete papers or folders with `delete-paper` and `delete-folder` (decision `docs/decisions/0028-agent-deletions.md`). They wait in the same place.
- Main: `apps/desktop/src/main/agent-terminal.ts`, `agent-terminal-ipc.ts`, `start-agent-terminal.ts`; page: `renderer/hooks/use-agent-terminal.ts`, `renderer/agent-panel/`.

## How to get to it (user POV)

Install and sign in to Claude Code or Codex, start Kowhai, click AI 對話 at the top right and press ＋ Claude.

## Driving it with Playwright Electron

`pnpm verify --feature agent-panel`. The driver points `KOWHAI_CLAUDE_PATH` and `KOWHAI_CODEX_PATH` at shims that run `apps/desktop/e2e/fixtures/fake-agent-cli.mjs`, imports 20 papers and has the fake Claude run `kowhai-library papers` (the fake CLI runs whatever follows `run `), has it ask for a folder with `new-folder` and accepts that in 任務, has it ask to delete that folder and accepts that too, types into both, switches theme, hides and shows the panel, closes a tab and ends a talk.

End state that proves it: nine passing checks, and `agent-panel-empty.png`, `agent-panel-reads-library.png`, `agent-panel-folder-waits.png`, `agent-panel-deletion-waits.png`, `agent-panel-light.png`, `agent-panel-dark.png` and `agent-panel-ended.png`.

## Gotchas

- Hidden tabs stay in the page: use `[data-testid="agent-terminal"]:not([hidden])`.
- Long lines wrap into separate rows, so match short text.
