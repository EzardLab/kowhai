
## Zotero RDF and folders (2026-12-17)

Ezard imported 300 papers from a BibTeX export and lost his Zotero folders: BibTeX and CSL JSON carry no collections. Zotero's own RDF export does. `parseZoteroExport` now also reads a Zotero RDF file (`.rdf`, or text that starts with `<`) and returns its collections next to its papers.

| Step | How |
|---|---|
| Reading the XML | `@xmldom/xmldom` 0.9 (MIT, no dependencies) in `boundaries/xml.ts`. Electron main has no `DOMParser`, and a regex reader would trip on entities and nesting. 0.8 was ruled out because its types pull the browser DOM types into every Node package that imports the importer, which broke `fetch` body types in `packages/sync` |
| Papers | Every top-level node with a `z:itemType` other than attachment, note and annotation. Title, authors, editors, date, pages, abstract, URL, publisher and place, tags, language, volume and number, and from its container (inline or by reference) the container title, volume, issue, ISSN, ISBN and DOI. Zotero types map to CSL types; then `cleanCslItem` as for the other formats |
| A DOI on a shared journal | Zotero writes an article's DOI on its journal node, and two articles in the same journal share that node. A DOI is taken from the journal only when no other item points to the same node, so one article never gets another's DOI and is never merged with it |
| Folders | Each `z:Collection` gives a name, the papers it holds (attachments and notes left out) and, when another collection lists it, its parent |
| Into the library | `fileImportedCollections(library, member, papers, collections)` runs after `addImportedPapers`. Each imported paper is matched to the library paper with the same DOI, arXiv id or title and year, so papers that were already there (from an earlier BibTeX import) go into the folders too. A folder with the same name under the same parent is reused, so importing the same file twice adds nothing. Names longer than core's 100 characters are cut; a folder with no name is left out and reported; a loop of parents is broken at the top level |

How Ezard keeps his folders: in Zotero, File > Export Library…, format Zotero RDF, without "Export Files".
