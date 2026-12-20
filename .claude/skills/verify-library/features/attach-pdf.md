# Add a PDF to a paper that has none

A paper that came in without a PDF (from a Zotero export, a DOI or an arXiv number) gets a PDF the member picks, straight from the paper's details. Nothing is looked up, so this also works for PDFs without a DOI.

## Sub-features

- 全部論文 → select a paper marked 僅書目 → `paper-attach-pdf` ("加入 PDF") opens the file picker (`paper-attach-pdf-file`).
- Main (`import:attach-pdf`, `attachPdf` in `apps/desktop/src/main/import-calls.ts`) counts the PDF's pages (`countPdfPages`; a password-protected PDF gets no count), checks the paper can take the file (`fileAttachRefusal`), keeps it as `papers/<sha256>.pdf`, then sets its sha256 and page count on that paper (`attachFileToPaper` in `packages/importer`).
- `paper-attach-pdf-report` says "已加入「<file>」，可以開始閱讀。" and the details switch to "有 PDF"; the button goes away.
- Refusals, shown as "沒有加入：…": the paper already has another PDF; the file already belongs to another paper; the file is not a readable PDF; the paper is gone.
- Not shown in the sample library (`#/library?sample`).

## How to get to it (user POV)

Import a Zotero export without files, open 全部論文, click a paper, click "加入 PDF" and choose its PDF. Then "開始閱讀".

## Driving it with Playwright Electron

`pnpm verify --feature attach-pdf`. The driver launches its own profile:

1. Imports `packages/importer/test/fixtures/zotero/library.json` (20 papers, no PDFs).
2. Selects "Deep learning": the details say 僅書目 and offer 加入 PDF. Screenshot `attach-pdf-before`.
3. Chooses `apps/desktop/e2e/fixtures/sample-paper.pdf` (it has no DOI): the report line, "有 PDF", "20 篇，1 篇有 PDF" and one file in `papers/`. Screenshot `attach-pdf-attached`.
4. Selects "Attention Is All You Need" and chooses the same file: refused because it is Deep learning's. Screenshot `attach-pdf-refused`.
5. Back on Deep learning, "開始閱讀" opens `Deep learning.pdf` with its text. Screenshot `attach-pdf-reader`.

End state that proves it: five passing checks and the four screenshots.

## Gotchas

- The library summary and the "有 PDF" line update only after main's library change event reaches the renderer, so wait for them rather than reading them once.
