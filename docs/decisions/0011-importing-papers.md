
## Zotero RDF and folders (2026-12-17)

Ezard imported 300 papers from a BibTeX export and lost his Zotero folders: BibTeX and CSL JSON carry no collections. Zotero's own RDF export does. `parseZoteroExport` now also reads a Zotero RDF file (`.rdf`, or text that starts with `<`) and returns its collections next to its papers.

| Step | How |
|---|---|
| Reading the XML | `@xmldom/xmldom` 0.9 (MIT, no dependencies) in `boundaries/xml.ts`. Electron main has no `DOMParser`, and a regex reader would trip on entities and nesting. 0.8 was ruled out because its types pull the browser DOM types into every Node package that imports the importer, which broke `fetch` body types in `packages/sync` |
| Papers | Every top-level node with a `z:itemType` other than attachment, note and annotation. Title, authors, editors, date, pages, abstract, URL, publisher and place, tags, language, volume and number, and from its container (inline or by reference) the container title, volume, issue, ISSN, ISBN and DOI. Zotero types map to CSL types; then `cleanCslItem` as for the other formats |
| A DOI on a shared journal | Zotero writes an article's DOI on its journal node, and two articles in the same journal share that node. A DOI is taken from the journal only when no other item points to the same node, so one article never gets another's DOI and is never merged with it |
| Folders | Each `z:Collection` gives a name, the papers it holds (attachments and notes left out) and, when another collection lists it, its parent |
| Into the library | `fileImportedCollections(library, member, papers, collections)` runs after `addImportedPapers`. Each imported paper is matched to the library paper with the same DOI, arXiv id or title and year, so papers that were already there (from an earlier BibTeX import) go into the folders too. A folder with the same name under the same parent is reused, so importing the same file twice adds nothing. Names longer than core's 100 characters are cut; a folder with no name is left out and reported; a loop of parents is broken at the top level |

How Ezard keeps his folders: in Zotero, File > Export Library…, format Zotero RDF.

## PDFs from a Zotero export with files (2026-12-17)

Ezard asked for the PDFs to come in with the papers ("一起匯入 PDF"). With "Export Files" ticked, Zotero writes a folder holding `Exported Items.rdf` and `files/<n>/<name>.pdf`; each attachment node in the RDF names its file by a path relative to the RDF, in `z:path`. The first version read only `rdf:resource`, because its test export was written by hand, so a real export brought no PDFs; both are read now and the test exports use `z:path`.

| Step | How |
|---|---|
| Which files | `readZoteroRdf` gives each item the paths of the attachments it links (`link:link`) whose type is `application/pdf` (or, with no type, whose path ends in `.pdf`), in the order Zotero wrote them. Snapshots and attachments with no parent are left out. `parseZoteroExport` returns them as `attachments`, tied to paper positions |
| Where the files are read | Electron main, because the renderer has no file access. Preload passes the picked file's path (`webUtils.getPathForFile`); main uses its folder only if the path is absolute, ends in `.rdf`, its name is the picked file's name, and the file there holds the same text the renderer sent (so the renderer cannot point main at a folder by making up a path). Each path is resolved inside that folder (as written, then percent-decoded), and refused if it or its real path (after links) leaves the folder, if it is over 500 MB, or if its first 1 KB has no `%PDF-` |
| One PDF per paper | Core keeps one PDF per paper. The first readable PDF of a paper is used; later ones are a fallback, so a paper whose main PDF is missing gets its supplement rather than nothing |
| Into the library | `attachImportedFile(library, paper, { sha256 })` matches the paper as `fileImportedCollections` does. It sets the PDF on a paper without one, leaves a paper whose PDF differs as it is (reported), and never sets a PDF that already belongs to another paper. Main stores the bytes through `LibraryHost.savePaperFile`, the same path as a PDF opened in the reader, so sync (local folder or Google Drive) uploads them. Page counts are left out, as for a PDF opened in the reader |
| What the report says | "帶進 N 個 PDF" in the summary; one problem line per paper whose PDFs are missing, with Zotero's paths; or, when not one of the export's PDFs is there, one line asking to tick 匯出檔案 |

How Ezard brings his PDFs: in Zotero, File > Export Library…, format Zotero RDF, tick "Export Files", save, then pick the `.rdf` inside the folder Zotero made. Papers already imported get their PDFs and stay in their folders.
