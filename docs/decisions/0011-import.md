# 0011 Importing papers: Zotero export files, DOI and arXiv

Date: 2026-12-13. Phase 1 #2, first pull request (parsers and lookup, no screen yet).

## Decision

Import code lives in a new package, `packages/importer` (`@kowhai/importer`). It turns outside data into core's `NewPaper` shape (`csl`, `doi`, `arxivId`) and adds papers only through core's `addPaper`.

| Way in | What it reads | How |
|---|---|---|
| Zotero export file | BibTeX (`.bib`) or CSL JSON (`.json`), as Zotero 7 writes them ([0007](0007-v1-scope.md) point 4) | `parseZoteroExport(text, fileName)`. BibTeX goes through citation-js; CSL JSON through zod. One bad entry is reported by name and the rest still import |
| DOI | Any written form: `10.…`, `doi:…`, `https://doi.org/…`, percent-encoded | `createMetadataLookup(http).byDoi(doi)` asks doi.org for CSL JSON (`Accept: application/vnd.citationstyles.csl+json`) |
| arXiv id | `1706.03762`, `arXiv:1706.03762v7`, `hep-th/9711200`, abs and pdf links | `byArxivId(id)` asks doi.org for the paper's DataCite DOI, `10.48550/arXiv.<id>` |
| Text of a PDF | arXiv stamps and DOIs on the first pages | `findIdentifiers(text)`; the page text itself comes from #5's `extractPageTexts` |

Every paper passes through `cleanCslItem`, which keeps only variables defined by CSL 1.0.2, turns arrays and numbers into the strings CSL expects, reads date parts written as strings (Zotero does), maps Crossref type names (`journal-article`) to CSL types, and finds the arXiv id in a DOI, a URL, or Zotero's `number` and `note` fields. DOIs are stored in lower case; arXiv ids without their version.

`planImport(existing, incoming)` skips a paper already in the library, or earlier in the same file, by DOI, by arXiv id, or, for a paper with neither, by title and year. `addImportedPapers(library, memberId, papers)` runs that plan and calls `addPaper` for the rest.

## Why

- **doi.org content negotiation instead of the Crossref and arXiv APIs named in the plan.** One request type covers Crossref, DataCite (every arXiv paper has a DataCite DOI) and the other registration agencies, and the answer is already CSL JSON, the format core stores. The Crossref works API and the arXiv Atom feed would need two converters and an XML parser. If DataCite is ever slow to list a new arXiv paper, an arXiv Atom source can be added behind the same `MetadataLookup` interface.
- **Metadata always comes from the registry, never from an agent.** A person types the DOI or arXiv id, or picks the file. A paper an agent finds on a topic goes through core's `proposePapers` and stays pending until a person confirms it (#5).
- **citation-js for BibTeX.** It reads LaTeX accents, `@string` macros, months and name lists, which a hand-written parser would get wrong. MIT licence; its dependencies are MIT, ISC (`cjs`) and BSD-3-Clause (`moo`), all compatible with AGPL-3.0.
- **The network sits behind an injected `HttpGet`.** Tests replay files; Electron main passes `fetchHttp()`. No test touches the network.
- **No core change.** The package depends on core, like sync and agent-runner.

## Test data

- `packages/importer/test/fixtures/doi-org/`: doi.org answers for a Crossref DOI, two arXiv DataCite DOIs, a missing DOI, a landing page without CSL and a server error. They are **hand-written** in the shape doi.org returns, because the environment that built this could not reach doi.org, Crossref or arXiv. `pnpm --filter @kowhai/importer record` replaces them with live answers; each file's `source` says which it is.
- `packages/importer/test/fixtures/zotero/`: a 20-paper Zotero export in both formats (4 real papers, 16 made up with the `10.5555` test prefix), a BibTeX file with one broken entry and a messy CSL JSON file.
- Ezard's own 20-paper Zotero export replaces the made-up export before #2 is called done ([0006](0006-phase-0-review.md)).

## What was tested

`pnpm test` (`packages/importer/src/*.test.ts`): written forms of DOIs and arXiv ids (property tests: every form gives the same id back, arXiv ids survive the DOI round trip, every DOI in running text is found); CSL cleaning (property test: any JSON input gives a CSL item with a type and a title, or a refusal); both Zotero formats give the same 20 papers; a broken BibTeX entry is reported and the rest import; title and DOI round trips through BibTeX and CSL JSON (property tests); every doi.org answer, including network failure (property test: the lookup never throws); duplicates (property test: each paper is added once, whatever the order); and the 20 papers written into a core library, with a second import of the BibTeX copy adding nothing.

## Checking an export by hand

`pnpm --filter @kowhai/library-cli start import-check <full path to export.bib or .json>` reads a Zotero export without touching any library and prints how many papers it read, how many have a DOI or an arXiv id, how many repeat, and which entries it could not read. This is how Ezard's 20-paper export gets its first check.

## PDF import (second importer pull request, 2026-12-17)

`identifyPdf(bytes, readPages, lookup)` turns the bytes of a PDF into a paper and a file record, without a screen yet.

| Step | How |
|---|---|
| File record | `pdfSha256(bytes)` (SHA-256, lower-case hex) and the page count, the two file fields core's `NewPaper` already has |
| Page text | An injected `PageTextReader`. Electron main will pass #5's `extractPageTexts` (agent-runner, PDF.js) once #37 merges; tests pass plain strings |
| Which identifier | `pdfIdentifiers(pages)` reads the first two pages only, so references at the end do not count. An arXiv stamp (`arXiv:1706.03762v7 [cs.CL] …`, printed in the margin of the paper's own first page) comes first, then DOIs and arXiv ids in the order they appear. A DOI broken at a line end after `/`, `-` or `_` is joined; one followed by a full stop is not |
| Metadata | The same doi.org lookup as typed DOIs and arXiv ids. If a candidate has no record, the next is tried, at most three |
| Into the library | `addImportedPdf(library, member, paper, file)`: the same file already in the library is not added again; a paper already there without a file (from a Zotero export or a typed DOI) gets the file through core's `setPaperFile`; a paper that already has a different file is left alone and reported; otherwise core's `addPaper` adds it with the file fields |

A PDF with no identifier on its first two pages, or none that doi.org knows, is reported with its hash and page count. The person then types the DOI; the app never makes up metadata from the PDF.

`findIdentifiers` now lists identifiers in text order (it listed every arXiv id before every DOI), so the import screen and PDFs both try the first one written.

Not in this pull request: picking the file and storing it (Electron main and the import screen, after #37 and #53 merge), Drive picker, and open-access download. Unpaywall asks every caller for an email address; which address to send is Ezard's call, so that waits. An arXiv paper's PDF address is fixed (`https://arxiv.org/pdf/<id>`) and needs no lookup.
