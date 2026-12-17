# Import papers

The import screen (匯入 in the icon rail, library section). The user adds papers from a Zotero export file, from a PDF, or by pasting DOIs and arXiv ids. Electron main does the work (`apps/desktop/src/main/import-calls.ts`): it parses the file or looks each id up through doi.org with `packages/importer`, adds new papers to the library through core, and skips papers already in the library. The renderer only gets a report back through `window.kowhai.importer`.

## Sub-features

- `import-file` takes one export file (`.json` CSL JSON, `.bib` BibTeX or `.rdf` Zotero RDF; an RDF file also files papers into folders, see [zotero-folders](zotero-folders.md), and from a Zotero export with files brings their PDFs, see [zotero-pdfs](zotero-pdfs.md)). Its text goes to main with the file name and, when the file is on disk, its path; the input is cleared so the same file can be picked again.
- `import-pdf` takes one PDF. Its bytes go to main with the file name (`import:pdf`). Main reads the first 2 pages with pdfjs (`apps/desktop/src/main/pdf-page-reader.ts`), finds a DOI or arXiv id there, looks it up through doi.org and adds the paper with the PDF's sha256 and page count. A paper already in the library without a file gets the file attached; one that already has this file is listed under 已在書庫; one with a different file is a problem line. A PDF with no identifier gives "前 2 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI" and adds nothing. When the paper is added, attached or already has this file, main also saves the PDF into the library's `papers` folder (`LibraryHost.savePaperFile`), so paper file sync can upload it.
- `import-identifiers` and `import-lookup` ("查詢並加入") send the pasted text to main, which finds every DOI and arXiv id in it. Text with none gives one problem line "找不到 DOI 或 arXiv 編號".
- `import-report` shows after each run: `import-summary` (for example "新增 20 篇" or "新增 0 篇，20 篇已在書庫"), then the lists `import-added` (已加入), `import-repeated` (已在書庫) and `import-problems` (無法讀取, each line "where：message"). An empty list is not shown.
- `import-open-library` ("看書庫") shows when something was added and opens the library screen.
- `import-error` shows when the call to main itself fails (not for problems inside the file, which go in `import-problems`).

## How to get to it (user POV)

Start Kowhai, click 匯入 in the icon rail. In Zotero choose "匯出文獻庫" with format CSL JSON or BibTeX, then pick that file under "Zotero 匯出檔". Or paste something like `10.1038/nature14539 arXiv:1706.03762` into the box and click "查詢並加入".

## Driving it with Playwright Electron

`pnpm verify --feature import`. The driver clicks `nav-import`, sets `packages/importer/test/fixtures/zotero/library.json` (20 papers) on `import-file`, waits for "新增 20 篇", sets the same file again and waits for "20 篇已在書庫", then fills `import-identifiers` with "no identifier here", clicks `import-lookup` and reads the first `import-problems` line. Last it sets `apps/desktop/e2e/fixtures/sample-paper.pdf` (one page, no DOI) on `import-pdf` and waits for its problem line. It never reaches doi.org.

End state that proves it: six passing checks, `import-added.png` shows the report with 20 added titles, `import-problem.png` shows the "找不到 DOI 或 arXiv 編號" line, `import-pdf.png` shows the sample PDF's "前 2 頁找不到 DOI 或 arXiv 編號" line (which also proves main could read the PDF's text).

## Gotchas

- Every verify run starts from an empty user data folder, so the first import always adds all 20. Running it twice inside one app launch is how the repeat check works.
- The library screen does not list real papers until it is wired to the library data, so "看書庫" opens it but the papers may not show there yet.
- A PDF that finds a DOI needs doi.org, so verify and e2e only drive the no-identifier case. The found, attached and repeated cases are unit tests in `apps/desktop/src/main/import-calls.test.ts` with recorded replies.
- Lookups by DOI and arXiv id are tested with recorded doi.org replies, not live requests. The recorded replies are hand-written.
