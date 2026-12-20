# Drop PDFs onto the window

Drag PDFs from the file manager onto the library screen to add them as papers. Dropped on a folder in the 資料夾 column, they also go into that folder.

## Sub-features

- Overlay `pdf-drop-overlay` while files are dragged over the library screen (`hooks/use-file-drop.ts` listens on the window; only drags that carry files count, so dragging a paper row onto a folder is untouched). `pdf-drop-overlay-text` names the folder under the pointer.
- Each PDF goes through `window.kowhai.importer.pdf({ fileName, bytes, orFileName: true })`, the same main call as the 匯入 screen: first pages, DOI or arXiv lookup, duplicate check, file stored. `orFileName` adds a PDF with no identifier (or a failed lookup) under the title stored in the PDF (XMP `dc:title` or Info `Title`, read by `readPdfMetadata` in `packages/agent-runner/src/pdf-pages.ts`) when it looks like a real title, otherwise under its file name; the report then has `titleGuessedFrom` `pdf-metadata` or `file-name`. The report also carries `paperIds`.
- Card `pdf-drop-report` (bottom right): `pdf-drop-progress` (正在加入第 n 個 PDF，共 m 個, then 加入 a 篇，r 篇已在書庫，f 個沒有加入), one `pdf-drop-item` per file with `data-state` `waiting`, `adding`, `added`, `repeated` or `failed` and its reason, `pdf-drop-skipped` for files that are not PDFs, and `pdf-drop-close` once every file is done.
- Dropped on a folder row, the paper ids go to `window.kowhai.library.changeCollection({ kind: "add" })`; the line ends with ，放進「folder」.
- Off in the sample library (it is read only).

## How to get to it (user POV)

Open the library, drag one or more PDFs from the file manager onto the window and let go. To put them in a folder, let go over that folder in the 資料夾 column.

## Driving it with Playwright Electron

`pnpm verify --feature drop-pdfs`. Own empty profile at 1440×900. Real file-manager drags cannot be driven, so the driver dispatches `dragenter`, `dragover` and `drop` with a `DataTransfer` holding `File` objects built from `e2e/fixtures/sample-paper.pdf` (no DOI, Info `Title` 「Kowhai sample paper」):

1. Drags `sample-paper.pdf` and `notes.txt` over the library: overlay with 放開來把 PDF 加入書庫. Screenshot `drop-pdfs-overlay`.
2. Drops them: the PDF is 已加入「Kowhai sample paper」。…先用 PDF 檔內記的標題 under the title stored in it and listed in the library; notes.txt is skipped with 略過 1 個不是 PDF 的檔案：notes.txt. Screenshot `drop-pdfs-added`.
3. Makes a folder To read and drags the PDF over it: overlay says 放開來把 PDF 加入「To read」. Screenshot `drop-pdfs-folder-overlay`.
4. Drops it there: 已在書庫：「Kowhai sample paper」，放進「To read」 and the folder count is 1. Screenshot `drop-pdfs-folder`.

End state that proves it: five passing checks and four screenshots.
