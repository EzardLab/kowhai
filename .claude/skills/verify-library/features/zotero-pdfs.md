# Zotero PDFs

When Zotero exports a library with "Export Files" (匯出檔案) ticked, it writes a folder: `Exported Items.rdf` and a `files/` folder with each item's attachments, which the RDF names by relative path. Picking that `.rdf` file on the import screen also brings each paper's PDF into Kowhai.

## Sub-features

- Import: `import-file` with the `.rdf` from the export folder. Electron main reads, for each paper, the PDFs its attachments name, in Zotero's order, and keeps the first one it can read. Snapshots (HTML) and loose attachments with no parent are left out. The PDF is stored as `papers/<sha256>.pdf` in the user data folder and set on the paper, so sync uploads it like a PDF opened in the reader. `import-summary` gains "帶進 N 個 PDF".
- Missing PDFs: a paper whose PDFs are not in the export is listed in `import-problems` with the paths Zotero gave. When none of the export's PDFs are there (the export was made without 匯出檔案), one line says to tick it instead.
- Papers already in the library: a paper imported earlier without a PDF gets it. A paper that already has a different PDF keeps it, and the report says so. The same PDF is never set on two papers. Importing the same export again adds nothing.
- Safety: main reads only files inside the folder that holds the picked `.rdf`, refuses paths that leave it (`..`, absolute paths, links pointing out) and files that do not start like a PDF, and skips files over 500 MB.

## How to get to it (user POV)

In Zotero choose File › Export Library…, format Zotero RDF, tick "Export Files", and save. In Kowhai click 匯入 and, under "Zotero 匯出檔", pick the `.rdf` file inside the folder Zotero made. Then 全部論文 › a paper › 開始閱讀 opens its PDF.

## Driving it with Playwright Electron

`pnpm verify --feature zotero-pdfs`. The driver writes a 320-paper export with `e2e/zotero-export.ts` (30 folders, a one-page PDF per paper; papers 5, 50, 150 and 300 without their PDF; papers 7 and 50 with a second PDF; papers 1 to 3 with an HTML snapshot listed first). It launches profile A with a local sync folder, imports the export, checks the summary, the 3 missing lines and 317 stored PDFs, imports again and checks nothing new, checks that the library marks 317 papers PDF and 3 僅書目 and sorts by that column (`library-row-pdf`, `library-sort-pdf`), opens paper 1 and paper 50 (its second PDF) in the reader, syncs, then launches profile B on the same sync folder, syncs and opens paper 320.

End state that proves it: eight passing checks; `zotero-pdfs-marks.png` shows the marks, `zotero-pdfs-import.png` shows the summary, `zotero-pdfs-reader.png` paper 1 open, `zotero-pdfs-other-computer.png` paper 320 open on profile B.

## Gotchas

- `import-file` must be set with a file on disk. The renderer asks preload for the file's path (`webUtils.getPathForFile`); a file with no path imports papers and folders but no PDFs, and the report says so.
- The export layout is hand-written from Zotero 7's. Replace the generator's layout with a real export once Ezard has one.
