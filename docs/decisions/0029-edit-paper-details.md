# 0029 Members can edit a paper's details

Date: 2026-12-20. Phase 1 #1, the data model lane. Imports from Zotero, DOI and arXiv often get a title, an author or the venue wrong, and there was no way to fix them in Kowhai.

## Decision

`editPaperDetails(library, by, paperId, edit)` changes any of a paper's title, authors, year, venue, DOI and abstract. `edit` names only the details to change; `null` (or empty text) clears a detail that may be empty. It returns the paper as `getPaper` reads it afterwards.

| Detail | Input | Read back in the paper |
|---|---|---|
| `title` | text, trimmed, 1 to 1000 characters | `csl.title` |
| `authors` | a list of `{ family, given? }` or `{ literal }` (a group or a name that does not split), at most 1000; an empty given name is dropped; an empty list clears | `csl.author` |
| `year` | a whole number from 1 to 9999, or `null` | `csl.issued` = `{ "date-parts": [[year]] }` |
| `venue` | text up to 500 characters, or `null` | `csl["container-title"]`; the imported `container-title-short` goes, so the library does not keep showing the old short name |
| `doi` | a DOI (`10.xxxx/...`), or `null` | `csl.DOI` as written and `doi` in lower case, as the importer stores it |
| `abstract` | text up to 20000 characters, or `null` | `csl.abstract` |

Each changed detail is stored on the paper's Yjs map as its own field, `detail:<name>` = `{ value, by, at }`. `getPaper` and `listPapers` lay these fields over the imported `csl` before they check the paper with zod. `paperDetailEdits(library, paperId)` says who last changed each detail and when.

A detail that already has the asked value is not written, and an edit that changes nothing writes nothing. Bad input, an unknown member or an unknown paper is refused and writes nothing.

## Going back to the imported value

Added 2026-12-20. `resetPaperDetails(library, paperId, details)` removes the `detail:<name>` fields it is named, so `getPaper` shows the imported `csl` value for them again and `paperDetailEdits` no longer lists them. It is what the details form calls when a member clears a field someone edited. A detail that was never edited is skipped, and when none of the named details were edited nothing is written. An unknown detail is refused and an unknown paper is refused, and both write nothing. A stored edit in a shape this build cannot read is removed too. Who went back and when is not kept: the detail no longer has an edit, and the version history (0014) still has it.

If one device goes back while another edits the same detail, the edit stays on both after sync. The removal only removes the value that device had seen, and the new edit is a value it had not seen. `paper-details-reset.test.ts` tests this together with the cases above.

## How two devices merge

- **Different details:** both changes stay. Each detail is its own key on the paper's map, the same rule as annotations and reading status (0009). Editing `csl` as one value would have lost one side.
- **The same detail:** after the devices sync, both have the same one of the two values (Yjs picks it the same way everywhere). Nothing mixes, because a detail and its `by` and `at` are one value.
- **An edit and a file change or a reading status:** both stay, they are different keys.
- **An edit on one device while another removes the paper:** the paper stays removed.
- Restoring a version brings the details of that version back, as it copies every field of the paper (0009).

## Why each choice

- **Edits are kept beside the import, not written into it.** The imported `csl` stays as it came, so a later "show the imported value" or "undo my edit" needs no history. A field another build wrote in a shape this one cannot read is skipped, and the imported value shows.
- **Only these six details.** They are what the library table, the details panel, citations and duplicate checks use. Other CSL fields stay as imported until someone needs to edit them.
- **The year replaces the whole date.** An edited year that kept an imported month could make a date that never was.
- **DOI in lower case in `doi`, as written in `csl.DOI`.** Duplicate checks compare `doi` (0011); citations print `csl.DOI`.

## What was tested

`packages/core/src/library/paper-details.test.ts`: every detail changed and cleared, other CSL fields kept, who and when recorded, bad input refused without a write, no write when nothing changes, unreadable stored edits skipped, two devices editing different details keep both, two devices editing the same title end with one of the two on both (property test, 100 runs), removal and restore. `library.property.test.ts` adds detail edits to the random writes of the three-device merge test.
