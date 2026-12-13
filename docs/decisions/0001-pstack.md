# 0001 pstack pinned at a reviewed commit

Date: 2026-12-13. Decided by Ezard.

## Decision

Install the official Claude Code version of pstack (Lauren Tan, MIT) for this project only, pinned to one commit of `cursor/plugins`:

- Commit: `aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb` (2026-12-03, "feat(pstack): add /no-prose skill, eval playbook controls, and /reframe recipe (#1422)")
- pstack version: 0.15.51
- Plugin path in that repo: `harness/pstack/claude-code`
- Declared in `.claude/settings.json` as a git marketplace with `ref` set to the commit and a sparse checkout of `.claude-plugin` and `harness/pstack`.

## What the commit installs

- 60 skills, 2 subagents (`pstack:poteto-agent`, `pstack:comment-sicko`) and docs.
- No hooks, no MCP servers, no slash-command scripts. Nothing runs on install or on its own.
- Scripts that run only when a skill tells the agent to: `poteto-mode/scripts/bootstrap.ts` (runs `bun install` for the PR watcher), `poteto-mode/scripts/worktree-audit.sh` (read-only), `show-me-your-work/scripts/log.sh`, and `statechart` (downloads the TLA+ tools jar with a checksum and a Lean toolchain).

## What we use and skip

Use: `poteto-mode` for features, bugs and refactors; `create-verification-skill` and `maintain-verification-skill`; `tdd`, `no-comments`, `typescript-best-practices`, `how`, `why`.

Skip: `arena`, `swarm`, Orchestrate, the shipping and autopilot playbooks (they merge PRs on their own rules and force-push; our merge rule is in CLAUDE.md), babysit, worktree-cleanup, `statechart`, and anything that needs cursor-team-kit. Community ports are not installed.

`setup-pstack` is not run, because it writes `~/.claude/rules/pstack-models.md`, a user-level rule. Without it the skill defaults apply: Opus at xhigh for code and judgment, Fable and Opus at high for review panels.

## How to install on a machine

Open the repo in Claude Code and accept the project marketplace and plugin when asked, or run:

```sh
claude plugin marketplace add "https://github.com/cursor/plugins.git#aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb" --scope project --sparse .claude-plugin harness/pstack
claude plugin install pstack@cursor-plugins --scope project
```

## How to upgrade

Pick a newer commit, read the diff of `harness/pstack/claude-code` (`git diff <old> <new> -- harness/pstack/claude-code`), look for new hooks, MCP servers or scripts, then change `ref` in `.claude/settings.json` and write a new decision file.
