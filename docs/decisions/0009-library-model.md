# 0009 The library data model in core

Date: 2026-12-13. Phase 1 #1: core types and write functions, then the library in Electron main.

## Decision

The whole library is the one Yjs document that sync already moves between devices ([0005](0005-drive-sync.md)). `packages/core/src/library` owns its layout, its types and every write to it. Nothing outside core writes to the document's library parts.

| Part of the document | Holds | Each entry |
|---|---|---|
| map `members` | people in the library (only Ezard in v1) | `id`, `name`, `color`, `addedAt` |
| map `papers` | papers in the library | `id`, CSL JSON `csl` (needs `type` and `title`), optional `doi`, `arxivId`, `sha256`, `driveFileId`, `pageCount`, `addedBy`, `addedAt`, `fromCandidate` when an agent found it, and one field `reading:<memberId>` per member who has started or finished the paper (`reading` or `read`; none means unread), added 2026-12-19 |
| map `annotations` | highlights, underlines and notes on a page | `id`, `paperId`, `kind`, `page`, `rects` (PDF points), optional `quote` (W3C TextQuoteSelector: `exact`, `prefix`, `suffix`), `color`, `comment`, `visibility` (`team` or `private`), `authorId`, times, `replies` |
| map `jobs` | agent work | `id`, `kind` (`find-papers`, `extract-claims`, `summarize`), `paperIds`, optional `topic`, `requestedBy`, `startedAt`, and when it ends `finishedAt`, `outcome`, `model`, `claudeVersion`, `sessionId`, `summary` |
| map `claims` | claims an agent pulled from a paper | `id`, `paperId`, `jobId`, `text`, `page`, `quote`, optional `quoteCheck` (`matched`, `other-page`, `not-found`, `too-short`: the agent runner's quote check, for the review screen; older claims without it still read), `proposedAt`, `review` |
| map `paperCandidates` | papers an agent found on a topic | `id`, `jobId`, `csl`, `doi` or `arxivId`, `reason`, `proposedAt`, `review` |
| map `paperCollections` | named groups of papers (收藏集), added 2026-12-17 | `id`, `name`, optional `parentId` (the collection it sits in, added 2026-12-17 for Zotero's subcollections), `createdBy`, `createdAt`, and one field `paper:<paperId>` per paper in it |
| map `comparisons` | comparison tables across papers, added 2026-12-20 ([0032](0032-comparison-tables.md)) | `id`, `name`, `createdBy`, `createdAt`, one field `paper:<paperId>` per row (its order) and one field `question:<questionId>` per column (`text`, `addedBy`, `addedAt`, `order`) |
| map `comparisonCells` | an agent's answers in a comparison table, added 2026-12-20 ([0032](0032-comparison-tables.md)) | `id`, `comparisonId`, `paperId`, `questionId`, `jobId`, `text`, `page`, `quote`, optional `quoteCheck`, `proposedAt`, `review` |
| XML fragment `note:<paperId>` | the paper's note, for the Tiptap binding in #4 | rich text |

Write functions, all in `@kowhai/core`: `openLibrary(doc, { now, newId })`, `addMember`, `ensureMember` (a member with a known id, such as the owner of a personal library; two devices adding it end with one), `addPaper`, `setPaperFile`, `removePaper`, `addAnnotation`, `updateAnnotation`, `removeAnnotation`, `replyToAnnotation`, `startJob`, `finishJob`, `proposeClaims`, `verifyClaim`, `rejectClaim`, `proposePapers`, `verifyPaperCandidate`, `rejectPaperCandidate`, `createPaperCollection`, `renamePaperCollection`, `removePaperCollection`, `addToPaperCollection`, `removeFromPaperCollection`, `setReadingStatus`, `startReading`. Read functions: `listMembers`, `listPapers`, `listAnnotations` (private ones only for their author), `listJobs`, `listClaims`, `listPaperCandidates`, `listPaperCollections` and a `get` for each, plus `getReadingStatus`, and `paperNote` for the editor binding.

## Why each choice

- **"Pending" is a type, not a flag** (as [0007](0007-v1-scope.md) asked). `Claim<"pending">`, `Claim<"verified">` and `Claim<"rejected">` are different types, and so are the three `PaperCandidate` types. A verified item carries a mark that only `packages/core/src/library/boundaries/reviewed.ts` can add, so outside core no code can build one. `proposeClaims` and `proposePapers` return pending items only. `verifyClaim(library, claim, member)` and `verifyPaperCandidate(library, candidate, member)` take only a pending item and a member, record who and when, and are the only functions that return a verified item. `review-types.test.ts` checks this at type level.
- **A review happens once.** Verifying or rejecting checks the stored state first and refuses an item that is no longer pending. A rejection needs a reason and is kept, so later agent work can see what was turned down. Verifying with an edit keeps the agent's text as `originalText`.
- **A verified found paper becomes a library paper in the same step.** The new paper points back to its candidate with `fromCandidate`.
- **The review is one value.** `review` is stored whole (`pending`, or `verified` with `verifiedBy` and `verifiedAt`, or `rejected` with `rejectedBy`, `rejectedAt` and `reason`), so a merge can never mix a verifier from one device with a reason from another. A record that does not read as one of the three states is skipped, not shown as verified. Read back, a rejected item gives the person's reason as `rejectionReason`, so it never replaces a found paper's own `reason` (why the agent picked it); both stay readable. The stored field keeps the name `reason`, so libraries written before this change read the same.
- **One Yjs map per entry, one field per key.** Two devices that change different fields of the same annotation keep both changes. Ids come from the injected `newId`, so two devices never create the same key.
- **A collection has one field per paper.** Two devices that add different papers to the same collection, or rename it while the other adds a paper, keep every change. A list stored as one value would lose one side. A paper can be in several collections; removing a collection keeps its papers, and removing a paper takes it out of its collections. Names are unique ignoring case among the collections that share a parent (or among top-level ones), so two Zotero subcollections called "Methods" under different parents both fit; two offline devices can still each create the same name, and then both stay.
- **A collection can sit inside another.** `createPaperCollection(library, by, name, parentId?)` sets the parent once, when the collection is made, and the parent must already exist, so no chain of parents can loop. Removing a collection removes its subcollections too (their papers stay in the library), as Zotero does. If one device removes a parent while another, offline, adds a subcollection to it, the subcollection is read as a top-level one after they sync, so nothing in it is lost. There is no move yet: moving a collection under another while a second device does the opposite could make a loop, and needs its own rule when it comes.
- **Reading status is one value per member, kept on the paper.** A paper is unread, being read or read, never two at once, which tags could not promise. Each member has a field of their own, so a shared library does not mix up who read what. Unread is the missing field, so papers from before this change and newly imported ones need no write. It goes away with the paper and comes back with a restored version without extra code. `startReading` is for opening a paper: it turns unread into reading and leaves a read paper read.
- **Notes are top-level fragments named by paper.** Creating a nested Yjs type under the same key on two devices loses one of them; a top-level type with the same name merges instead.
- **Time and ids are injected.** Core never reads the clock or makes random numbers; `openLibrary` takes `now` and `newId`. Electron main passes the real clock and `randomUUID`; tests pass counters.
- **Everything read from the document goes through zod.** Another device may run an older or newer build, so lists skip entries they cannot read. Writes check their input with the same schemas and write nothing when it fails. Errors are values: every write returns `{ ok: true, value }` or `{ ok: false, error, message }`.
- **Lists are sorted by time, then id.** Yjs map order can differ between devices; the sort makes every device show the same order.
- **Annotations are people's only in v1.** Agent marks on the page come from claims (page and quote), so the "people only / with agent" switch in the plan does not need agent annotations.

## Restoring a version

`restoreLibrary(library, version)` (for #6, versions and export) makes the seven maps and every `note:<paperId>` fragment of the library equal to those of a saved version, in one transaction: entries only in the library are deleted, entries only in the version are copied in with the same id, entries in both get their changed fields set and missing ones deleted, annotation replies are copied into a fresh Yjs array, and a note's content is replaced with a copy of the version's. Stored reviews are copied as stored, so a restore cannot turn a pending item into a verified one. It returns how many entries were added, removed and changed (a changed note counts as one). The restore is a normal edit: it syncs like any other and a later restore can undo it. A version saved before collections existed has none, so restoring it removes the collections made since. A restore on one computer and new edits on another merge like any two edits.

## The library in Electron main

- `LibraryHost` (`apps/desktop/src/main/library-host.ts`) opens the core library on its document as `host.library`, with the real clock and `randomUUID`. Code in main reads and writes through the core functions with it, for example `addPaper(host.library, host.owner().id, ...)`. The renderer still reaches the library only through the preload; each feature adds the calls it needs to `window.kowhai`.
- `host.owner()` is the person the personal library belongs to: a member with the fixed id `owner`, added the first time it is asked for. Two computers of the same person both add it and end with one member after they sync. Renaming it to the Google account's name comes with sign-in on the real screens.
- The local file `library.kowhai` is written and read with `encodeDeviceFile` and `decodeDeviceFile` from `packages/sync`, the same code as the Drive device files, as the plan asked.

## Reading and writing the library from other features

The library lane in Electron main (phase 1 #7) owns loading, saving and syncing the document. Features reach it like this:

- **In main:** take the `LibraryHost` and call core's functions with `host.library` and `host.owner()`. Nothing else holds the document.
- **A call from the renderer:** in the feature's own file in `apps/desktop/src/main/`, call `serveLibraryCall(ipcMain, host, { channel, parse, run })` (`library-calls.ts`). `parse` turns the unknown input into the feature's type or `undefined`; unexpected input is refused before `run`, and `run` gets the host. Register it from `main/index.ts` with one line, add the channel to `ipcChannels` and the typed function to `window.kowhai` in the preload.
- **Knowing when to read again:** `host.onChange(listener)` in main, and `window.kowhai.library.onChanged(listener)` in the renderer, report every write once, after it is done, as `{ origin: "local" | "sync", parts }`. `parts` names the top-level parts of the document that changed (`members`, `papers`, `annotations`, `jobs`, `claims`, `paperCandidates`, `paperCollections`, `note:<paperId>`), so a screen reloads only when its part changed. `origin` is `sync` when the change came from another computer.

## Known edges

- Two devices of the same person that review the same item differently while offline end with one review, the same on both after they sync. If one of them verified a found paper and the other rejected it, the paper stays in the library while the candidate may read as rejected. Two devices verifying the same found paper offline add it twice. Both need the same person to act twice on two offline computers; #2's duplicate check by DOI and arXiv id will catch the second case.
- The same person marking a paper read on one offline computer and opening it on another ends with one of the two statuses, the same on both after they sync; it may be `reading`.
- An annotation or claim added on one device while another removes its paper stays in the document without a paper and is not shown.

## What was tested

- `pnpm test` (`packages/core/src/library/*.test.ts`):
  - Property test, 300 runs: three devices, up to 120 random writes of every kind (members, papers and their removal, annotations with edits, replies and removal, jobs, claims, found papers, verifying and rejecting, collections with renames, removal and papers added and taken out) mixed with syncs between random pairs, then every device syncs with every other. Every device ends with the same members, papers, annotations as each member sees them, jobs, claims, found papers and collections in the same order; every stored paper, job, claim and found paper reads back; every verified claim names a member. Removing the sort from `listClaims` on purpose makes it fail on the first run.
  - Property test, 200 runs: the same random writes without `verifyClaim` never produce a verified claim.
  - Property test, 200 runs: random edits, save a copy of one device's library, more random edits on all three devices, restore the copy. Every list (including notes) then equals the copy's, the seven maps match it exactly, a second restore changes nothing, and after every device syncs they all agree. Skipping deletes or skipping notes in `restoreLibrary` on purpose makes it fail within two runs.
  - Type tests: pending and rejected items, and a hand-built object with `state: "verified"`, are not accepted as verified; review functions accept only pending items.
  - `apps/desktop/src/main/library-host.test.ts`: papers and annotations written through core survive a restart and the saved file reads as a device file; two app profiles add a paper each, sync through a shared folder and both end with both papers and one owner.
  - Scenario tests for each write function, including refused input that writes nothing, a second review refused, a finished job that cannot add claims, private annotations, and a verified record without a verifier that is not read as verified.
