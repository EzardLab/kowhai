# Roadmap

What comes next for Kowhai, in rough order. This page gathers work that is spread across the decisions in `docs/decisions/` and open pull requests. A decision file is the source of truth: when the two disagree, the decision wins and this page gets fixed.

Last updated: 2026-12-20.

How to keep it current:

- A pull request that finishes an item here removes it (the feature then lives in `docs/feature-map.md`).
- A new decision that defers work adds a line here and links the decision.
- Items marked **Ezard decides** wait for him before anyone builds them.

## 1. Finishing phase 1 (the personal version)

Phase 1 is the personal library on Ezard's own computers ([0007](decisions/0007-v1-scope.md), lanes in [0008](decisions/0008-phase-1-order.md)).

| Item | State | Where |
|---|---|---|
| Undo, with its toasts | Proposal, not built. **Ezard decides.** Built as small pull requests; the UI needs the core write-origin change first | [0030](decisions/0030-undo.md) |
| Comparison tables filled by an agent | Table screen and the core `compare` job kind have merged; the job that fills cells from the PDFs, on the AI job queue, is next | [0032](decisions/0032-comparison-tables.md), [0038](decisions/0038-ai-job-queue.md) |
| Title for dropped PDFs from their own metadata | Open pull request | #198 |
| Split `pnpm verify` into shards in CI | After parallel CI | [0033](decisions/0033-ci-in-parallel-jobs.md) |
| Match found papers by title when they have no DOI or arXiv id | Not started | [0015](decisions/0015-find-papers.md) |
| Opening a paper from the library with a PDF first opened on another computer | Not started | [0005](decisions/0005-drive-sync.md), "Paper files" |

### Proven only on the fake Drive

Every Drive feature passes on the fake Drive in CI but has not run against Google itself ([0005](decisions/0005-drive-sync.md), "Not yet tested"). Run [the two-computer test](sync-two-computer-test.zh-TW.md) before calling phase 1 done:

- `drive.file` lets the same app on a second computer see the files the first one made.
- `appProperties` queries behave like the fake.
- Resumable PDF upload, moving and renaming files, and making and trashing shortcuts.
- Drive's request quotas.

## 2. Proposed, not approved

| Item | Condition | Where |
|---|---|---|
| Download open-access PDFs on their own | Only after PDF parsing runs in its own process ([0037](decisions/0037-pdf-parsing-in-a-worker-process.md)), arXiv first, and only after a person confirms the paper. Unpaywall waits: it needs an email and reaches any host. **Ezard decides** | none yet |

## 3. After phase 1

Deferred in [0007](decisions/0007-v1-scope.md) unless another file is named.

### Shared libraries

The largest piece. Today there is one library per Google account and one member, the owner.

- Several libraries per account.
- Inviting members and managing them (`members` already exists in core, [0009](decisions/0009-library-model.md)).
- Rules for several reviewers: how many members must confirm a claim or found paper. One is enough in v1.
- Moving a library to another Google account ([0005](decisions/0005-drive-sync.md)).

Ideas from comparing with Zotero groups, not yet decided:

- **Storage cost follows the uploader, not the owner.** Each member writes only their own device file and PDFs in a shared Drive folder, so a file counts against the quota of whoever uploaded it. A Google Workspace shared drive would let the organisation pay instead.
- **Annotations without the PDF.** A member who has not synced a PDF still sees the team's annotations once they open their own copy: matched by `sha256` first, then by the annotation's quote for another version of the same paper (publisher and arXiv). Annotations that cannot be placed are marked, not dropped.
- **Warn before Drive is full.** The sync screen shows how much the library's PDFs take and who uploaded them, and lets a person keep a large PDF on one computer only.
- **One paper, several libraries.** A paper in a personal and a shared library is recognised by DOI or `sha256` and links to the other library's annotations, instead of being copied.

**A second sync backend on Cloudflare.** Decided 2026-12-20: Google Drive stays the default for personal libraries, and a shared library can live on Cloudflare instead (a Worker, one Durable Object per library for the file index, R2 for device files and PDFs). One library has one backend at a time, and a library can move from one to the other. This avoids the Picker question below for shared libraries. The prototype is #216; Ezard merges anything Cloudflare-related himself.

**Check first:** with only the `drive.file` scope, Kowhai cannot see files someone else shared. A member may have to pick the shared folder once through the Google Picker to grant access. Build a small prototype with two Google accounts before writing the sharing decision; its result decides whether sharing uses a shared Drive folder at all.

### Other deferred work

- **Phones and tablets.** v1 is desktop only.
- **Code signing and Apple notarization.** Need paid accounts. Required before anyone but Ezard installs the app ([packaging](packaging.md)).
- **A TLA+ model of sync.** Only if sync ever deletes or replaces another device's file.
- **Interface skills (impeccable and others).** Installing them is its own pull request and decision, pinned like pstack ([0008](decisions/0008-phase-1-order.md)).
