# 0006 Phase 0 review and the phase 1 estimate

Date: 2026-12-13. Phase 0.6. Ezard asked the agents to make the phase 0 decisions themselves and to set aside only what needs him.

## Decision

- The reader stays zotero/reader ([0003](0003-zotero-reader.md)). Plain PDF.js is not built, so phase 1 item #3 keeps its 1 to 1.5 weeks and does not grow by the 3 to 4 weeks the plan held back for a fallback.
- Phase 1 is 7.5 to 9.5 weeks of work, inside the plan's 6 to 10. #7 shrinks because most of the sync work is done; #5 grows because it takes over the unfinished part of 0.4.
- The weeks size the work and set its order. They are not a calendar. Phase 0 was sized at 1 to 2 weeks and its build work took one day. What sets the calendar for phase 1 is the steps only Ezard can take and its done condition: he reads 20 papers in the app and syncs two computers for a week without losing anything.

## Phase 0 against its done conditions

| Step | Done condition in the plan | Result | Still open |
|---|---|---|---|
| 0.1 Repo and guardrails | Blank app passes CI on three systems; a renderer that imports `fs` is blocked | Met | None |
| 0.2 pstack | Commit pinned in a decision; verify-library starts the app and reports; one change made with poteto-mode | Met ([0001](0001-pstack.md)) | The Stop hook has not run in a real Claude Code session; pstack not installed on Ezard's computer yet |
| 0.3 zotero/reader | Open a PDF, highlight, reopen and the highlight is still there in core's format | Open and highlight met on three systems ([0003](0003-zotero-reader.md)) | Keeping highlights after reopening needs core's annotation type: moved to #3 |
| 0.4 claude -p | Every claim on 3 real papers has a page and a quote, every quote matched or flagged; CI replays recorded output | Runner and Electron wiring met on three systems ([0002](0002-claude-p-runner.md)) | Quote checking and recorded fixtures: moved to #5. A signed-in run on 3 real papers: Ezard |
| 0.5 Drive sync | Two devices edit offline and agree; 1,000 random orders converge | Met with two app profiles and a fake Drive ([0005](0005-drive-sync.md)) | Real Google account and two real computers: Ezard |

## Phase 1, re-estimated

| # | Item | Plan | Now | Why it changed |
|---|---|---|---|---|
| 1 | Data model and local storage | 1 | 1 | The local file already uses the same full-state format as a device file |
| 2 | Import | 1.5 to 2 | 1.5 to 2 | No change |
| 3 | Reading and annotation | 1 to 1.5 | 1 to 1.5 | zotero/reader works; adds keeping highlights from 0.3 |
| 4 | Notes | 0.5 | 0.5 | No change |
| 5 | Agent work and review | 1.5 to 2 | 2 to 2.5 | Takes quote checking and recorded fixtures from 0.4 |
| 6 | Versions and export | 0.5 to 1 | 0.5 to 1 | No change |
| 7 | Cross-device sync | 1 to 1.5 | 0.5 | Engine, Google sign-in, the 60-second background sync and compaction on every upload are done. Left: sync status on the real screens, syncing annotations and notes, the week on two computers |
| 8 | Packaging | 0.5 | 0.5 | No change |
| | Total | 7.5 to 10 | 7.5 to 9.5 | The plan's items add up to 7.5 to 10; its summary said 6 to 10 |

## What only Ezard can do

These are set aside and do not block the start of phase 1:

- Try sign-in and sync with his real Google account on two computers (steps in [0005](0005-drive-sync.md)). Needed before #7 is done.
- Run `claude -p` signed in on 3 real papers and check the claims. Needed before #5 is done.
- Export the 20 papers from Zotero as BibTeX or CSL JSON. Needed before #2 is done.
- Install pstack on his computer and see the Stop hook stop a turn once.
- Set the GitHub Actions policy so the CLA check can start on pull requests ([0004](0004-cla.md)).
