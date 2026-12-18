# 0007 What the personal version (phase 1) includes

Date: 2026-12-13. Phase 0.6. The first five points are Ezard's own decisions from 2026-12-13, written down here so every agent finds them in one place. The rest were decided by the agents and can be changed by Ezard at any time.

## Ezard's decisions

1. **Desktop only.** macOS, Windows and Linux. Phones and tablets come later.
2. **The repository is public.**
3. **Keys live only in GitHub Actions secrets.** Never in the repository, in an issue, a pull request or a message. A build that needs a key on a person's own computer reads it from the shell.
4. **Zotero comes in through a local export file only.** BibTeX or CSL JSON exported from Zotero on the person's computer. No Zotero API, no Zotero account, no Zotero MCP.
5. **Kowhai gathers papers itself.** By DOI, by arXiv id, from a PDF, and by asking an agent to find papers on a topic. Anything an agent produced, a found paper or a claim, is "pending" (待確認) until a person confirms it.

## Decided by the agents

- **"Pending until a person confirms" is a type, not a flag.** Agent output is created only as `pending`; only a confirm function that takes a member returns a `verified` value (plan, section 2). #1 builds this in `packages/core`, and #5 uses it for both found papers and claims.
- **One member's confirmation is enough in v1.** Rules for several reviewers come with sharing, after phase 1.
- **The chat sidebar is not in phase 1.** The design page marks it optional. The one-off agent work in #5 runs on `claude -p` and covers the done condition (read 20 papers, review the agent's claims). A chat needs the Claude Agent SDK, a new dependency whose terms are not an open source license and have to be read first, and a new permission flow for file reads and writes. Revisit after #5 ships: if Ezard finds himself wanting to ask follow-up questions about a paper, it becomes the first item after phase 1. Ezard can bring it forward by saying so. (Brought forward on 2026-12-17: [0021](0021-agent-panel.md).)
- **No code signing in phase 1.** The packaged app is for Ezard's own computers. Signing and Apple notarization need paid accounts and come before anyone else installs it.
- **No TLA+ model in phase 1.** The plan named it for the race between writing change files, merging and deleting old files. Sync no longer deletes files: each device rewrites its own one file with the full merged state ([0005](0005-drive-sync.md)), and the 1,000-run property test covers the orders that remain. Revisit if sync ever adds a step that deletes or replaces another device's file.
- **One library per Google account.** As built in 0.5. Several libraries come with sharing.
