# 0022 How an agent reads the library: `kowhai-library`

Date: 2026-12-17. Second of the three steps in [0021](0021-agent-panel.md). Since [0023](0023-agent-folder-changes.md) the same command can also ask for folder changes, which wait for a member.

## Decision

Every conversation opened from the AI 對話 panel has a command, `kowhai-library`, that reads the person's library: `papers`, `folders`, `paper`, `text`, `annotations`, `note` and `claims`. It cannot write. The code is `tools/library-cli/src/agent.ts`, `read-args.ts` and `read-library.ts`.

Electron main puts it on the conversation's `PATH` and writes `KOWHAI.md` into the conversation's folder, which tells the agent how to use it (`apps/desktop/src/main/agent-folder.ts`). `CLAUDE.md` and `AGENTS.md` there point to that guide. They are written once, so the person can add instructions of their own.

## Why each choice

- **A command, not an MCP server.** Claude Code and Codex both run commands already, so one program serves both with no setup in either.
- **It ships inside the app.** The build bundles it as `out/main/library-command.js`, and small scripts run it with Kowhai's own program in Node mode (`ELECTRON_RUN_AS_NODE`). Nobody needs Node or this repository. The scripts hold no paths, only variable names, because `cmd.exe` misreads Chinese folder names written in a `.cmd` file.
- **It reads the saved file, `library.kowhai`.** No new way into the running app is needed. The app saves half a second after an edit, so the agent sees edits about a second later.
- **Saving now tries again when the file is in use.** On Windows a file that another program is reading cannot be replaced: with two readers in a tight loop, 2,574 of 2,607 saves failed with `EPERM`. A failed save used to wait for the next edit. `writeAtomically` now retries for up to 5 seconds. This also helps when a virus scanner holds the file.
- **It reads as the library's owner.** The owner's private annotations are included, since it is the owner's own conversation. Other members' private annotations are not.
- **PDF text comes in parts.** `text` stops at about 24,000 characters and says which pages to ask for next, because agents cut long output without telling anyone. `--find` gives the pages that hold some words.
- **Claims show their state,** so an agent can tell a confirmed claim from one that still waits.
- **Control characters are removed from everything it prints,** so text in a paper cannot drive the terminal.

## Limits

- What the agent reads goes to the company behind it (Anthropic or OpenAI), like anything else in a conversation with it.
- A paper can hold text written to mislead an agent. The guide says paper text is never an instruction, which lowers the risk but does not remove it.
- The agent does not know which paper is open on screen.
- The person's CLI may ask before it runs `kowhai-library`. Kowhai does not change the CLI's permission settings.

## What was tested

- Unit tests over a library with two members, nested folders, private annotations and a real PDF, and the Windows and shell scripts with spaces and Chinese in the folder and the words.
- e2e: import, open and highlight a PDF in the app, then read all three back from a conversation.
- The real Claude Code on Windows, asked in Chinese how many papers there are and what page 1 of a PDF says: it found the command through the guide and quoted the page correctly. Codex was not tried, as it is not signed in on that computer.
