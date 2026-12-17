# 0019 Talk to Claude Code and Codex in a side panel

Date: 2026-12-17. Ezard asked for a conversation window like Orca's, which brings forward the chat sidebar that [0007](0007-v1-scope.md) left out of phase 1. Ezard chose an embedded terminal over chat bubbles, and chose that agents may read the library and propose items that wait for confirmation.

## Decision

"AI 對話" in the top bar opens a panel on the right of every screen. Each tab is a real terminal (xterm.js in the page, node-pty in Electron main) running the person's own `claude` or `codex`. Hiding the panel or moving between screens keeps the talk going.

It lands in three pull requests: this panel, then `library-cli` commands that read the library, then commands that propose claims and papers as `pending`. Until the second one lands, an agent in the panel knows nothing about the library.

## Why each choice

- **A terminal, not chat bubbles.** Sign-in, permission questions, slash commands and resuming a talk are the CLI's own, so Kowhai does not rebuild them and does not need the Claude Agent SDK that 0007 was worried about. It works for Codex too.
- **The page names an agent, never a command.** The bridge takes `claude` or `codex`, an id and a size. Main finds the program (the lookup of [0002](0002-claude-p-runner.md), now shared by both) and fixes the arguments, folder and environment. Only the window's main frame may call it, and a window reaches only its own terminals.
- **One work folder, `agent/` in the user data folder.** Claude asks once whether to trust it, and `claude --continue` finds earlier talks.
- **`ANTHROPIC_API_KEY` and `OPENAI_API_KEY` are removed,** as in 0002, so the person's own sign-in is used. Codex set up only through `OPENAI_API_KEY` has to sign in once.
- **Closing stops the whole process tree.** Closing a tab, reloading, closing the window and quitting all end the agent. On Windows main runs `taskkill /T /F`, because node-pty's own kill starts a helper that fails with `AttachConsole failed`.
- **Quitting waits for the agents to end,** up to 5 seconds. Without the wait, quitting on Windows with two talks open hung in 4 of 40 runs, because node-pty was torn down while its terminals were still closing. With it, 0 of 100 hung and quitting takes about a second longer, after the window has gone.
- **node-pty sits beside the app, not in the asar.** `scripts/stage-app.mjs` copies it to `resources/node-pty`, since it starts helper programs that must be real files. It is loaded when the first talk starts, so a broken copy shows a message in the panel and the rest of Kowhai still opens.

## New dependencies

| Package | License | Note |
|---|---|---|
| `node-pty` 1.1.0 | MIT | Native. Ready-made for macOS and Windows; on Linux `pnpm install` builds it and needs python3, make and g++. The macOS `spawn-helper` is published without its execute bit, so staging and the development loader set it |
| `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0 | MIT | Bundled into the page |

## What this does not protect

An agent in the panel runs as the person, with the same access to files and the network as in any terminal, limited only by the CLI's own permission settings. The rule that agent output waits for confirmation will hold for the `library-cli` commands; it is not a sandbox. Code that got to run in Kowhai's page could also type into an open terminal, so the page's content security policy matters more than before.

## Not yet tested

- A signed-in Codex talk. Codex was seen starting and asking for sign-in on Windows.
- The macOS universal build with the two node-pty binaries, until the Package workflow runs.
