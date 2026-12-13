# 0002 Start `claude -p` from packages/agent-runner

Date: 2026-12-13. Phase 0.4, launch part.

## Decision

`runClaude()` in `packages/agent-runner` starts the person's own Claude Code CLI as `claude -p --output-format stream-json --verbose`, sends the prompt on stdin, reads one JSON event per line, and returns a typed result. It never rejects for a run that went wrong; every failure is a value in `ClaudeRunError`.

| Case | Result |
|---|---|
| Run finished | `ok: true` with `text`, `structured` (from `--json-schema`), `sessionId`, `numTurns`, `durationMs`, `costUsd`, `claudePath` |
| Claude reported an error (for example not signed in) | `claude-error` with Claude's message and exit code |
| claude not found | `not-installed` with every path searched |
| Working folder missing | `bad-cwd` |
| Timeout | `timeout`; the process tree is stopped |
| `AbortSignal` fired | `cancelled`; the process tree is stopped |
| Crash with no result line | `exited` with exit code and the last 16 KB of stderr |
| Output that is not stream-json, or no result line | `bad-output` |

## Why each choice

- **Prompt on stdin, not as an argument.** No length limit, no quoting of paper text, and nothing the user typed reaches a shell on Windows.
- **`stream-json`.** Progress events (`init`, assistant text) reach the UI while the run goes on. `--verbose` is required for this format in `-p` mode.
- **Find claude ourselves.** A macOS app opened from Finder gets `PATH=/usr/bin:/bin:/usr/sbin:/sbin`, so after `PATH` we also look in `~/.local/bin` (native installer), `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`; on Windows `%USERPROFILE%\.local\bin` and `%APPDATA%\npm`, using `PATHEXT`. The folder claude was found in is put first on the child's `PATH`, so an npm-installed claude can find `node`.
- **Windows `.cmd` shims.** Node refuses to spawn `.cmd` files directly. For `claude.cmd` we run `cmd.exe /d /s /c` with every argument quoted and caret-escaped twice (the cross-spawn method for shims: cmd parses the line once for `/c` and again when the shim expands `%*`; with one escape the JSON schema test failed on Windows CI), written in `command-line.ts` instead of adding a dependency. `claude.exe` is spawned directly.
- **Stopping the whole tree.** POSIX: the child gets its own process group; we send SIGTERM to the group, then SIGKILL after 2 s. Windows: `taskkill /T /F`. A run resolves only after the process closes (or 10 s after the kill at most).
- **`ANTHROPIC_API_KEY` is removed from the child's environment.** The product runs on each person's own Claude subscription. With the key set, Claude Code bills the API key instead.
- **Arguments are a closed set.** Only `maxTurns`, `allowedTools` and `jsonSchema` become flags; `maxTurns` must be a positive integer and tool names may hold only letters, digits, space and `_.:*()-` (no commas, since we join with commas). Bad options throw `RangeError`.
- **zod at the boundary.** `boundaries/stream-line.ts` checks each line with zod through `parseJson` from core. Unknown event types pass through by name, so new CLI events don't break runs. `zod` is now listed in agent-runner's `package.json`; it is the same version core already uses.

## What was tested

- CI, on Linux, macOS and Windows: a fake claude (`packages/agent-runner/test/fake-claude.mjs`) installed on `PATH` as a `claude` shell script, or as `claude.cmd` on Windows, so the Windows run covers the `cmd.exe` quoting path. Tests cover success, prompt and cwd passthrough, a JSON schema full of `" & % ^ | ( ) ! < > \`, tools and max turns, the API key being removed, chunked CRLF output, Claude's own error, crash, garbage output, missing result, timeout and cancel (both check that a grandchild process is gone), already-aborted signals, a missing claude, a missing folder and bad options. Path search is unit-tested for macOS, Linux and Windows rules.
- Against the real CLI (Claude Code 2.1.346, Linux, not signed in): the runner found it on `PATH`, sent the prompt on stdin, streamed events, and returned `claude-error` with "Claude Code isn't signed in" and exit code 1. Cancel after 300 ms returned in about 0.4 s and timeout at 50 ms returned in about 0.1 s, with no `claude` process left. A missing claude returned `not-installed`.

## Not yet tested

- A signed-in run with real output. The field name `structured_output` for `--json-schema` results is taken from the CLI build, not from a successful run.
- The real CLI on macOS and Windows, a packaged app opened from Finder, and an npm `claude.cmd` install.
- Calling `runClaude` from the Electron main process. That wiring (IPC, what the renderer may ask for) touches Electron main, so Ezard reviews it separately.

## Still to do in phase 0.4

Quote checking against page text, recording real output as CI fixtures, and the run on 3 real papers, which needs a signed-in Claude Code.
