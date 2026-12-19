# Zotero folders (資料夾)

Zotero keeps papers in folders (collections), which can sit inside each other. BibTeX and CSL JSON exports drop them; a Zotero RDF export keeps them. Importing one puts the library's papers into the same folders, and the side bar shows them as a tree.

## Sub-features

- Import: picking a `.rdf` file on `import-file` adds new papers as usual, then creates each folder (or reuses one with the same name under the same parent) and puts the file's papers in it. Papers that were already in the library, matched by DOI, arXiv id or title and year, go in too. `import-summary` ends with "放進 N 個資料夾"; `import-folders` lists each folder path with its paper count, for example "Thermal hydraulics / Thermal striping（1 篇）". Importing the same file twice adds nothing new.
- Side bar: `nav-collections` under 資料夾 lists top-level folders sorted by name, each a `nav-collection` button with its paper count, its subfolders' papers included and each paper counted once. A folder with subfolders has `nav-collection-toggle` (▸ / ▾) to show them. With no folders, `nav-collections-empty` says "還沒有資料夾".
- Filtering: clicking a `nav-collection` opens the library screen with the papers of that folder and every folder below it, as many as its count says, and `library-title` set to the folder's path. The folder's button gets `aria-current="page"` and 全部論文 loses it. A folder with no papers shows `collection-empty`. Clicking 全部論文 (`nav-library`) shows the whole library.
- Sync: folders are part of the library, so they reach other computers with the next sync and the 資料夾 column reloads when they change.

## How to get to it (user POV)

In Zotero choose File › Export Library…, format Zotero RDF, and save. Ticking "Export Files" also brings the PDFs, see [zotero-pdfs](zotero-pdfs.md). In Kowhai click 匯入 and pick that file under "Zotero 匯出檔". The folders appear in the 資料夾 column on the library screen.

## Driving it with Playwright Electron

`pnpm verify --feature zotero-folders`. The driver clicks `nav-import`, sets `packages/importer/test/fixtures/zotero/library.rdf` (4 papers, 4 folders, one nested) on `import-file`, waits for "放進 4 個資料夾" and reads `import-folders`. Then it reads the top-level folder names, clicks "Machine learning" and counts the rows (3), opens the first toggle (Thermal hydraulics), clicks "Thermal striping" and checks the title path and one row, and last clicks `nav-library` and checks the title is 全部論文.

End state that proves it: six passing checks, `zotero-folders-import.png` shows the report with the folder list, `zotero-folders-tree.png` shows the open tree with Thermal striping selected and its one paper.

## Gotchas

- When the import feature ran first in the same launch, the 4 RDF papers are already in the library, so the summary says "4 篇已在書庫" instead of adding them. The folder checks are the same either way.
- The fixture is hand-written in the layout Zotero 7 writes. Ezard's own RDF export should replace it, or be added beside it, once he has one.
