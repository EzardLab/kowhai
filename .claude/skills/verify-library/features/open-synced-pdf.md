# Open a paper's PDF from the library

A paper in the library opens in the reader from the PDF kept on this computer, including a PDF that arrived by sync from another computer.

## Sub-features

- 全部論文 → select a paper → `paper-read` ("開始閱讀") switches to the reader and asks Electron main for the paper's kept PDF (`reader.openStoredPaper(paperId)`).
- Main looks the paper up by id and reads `papers/<sha256>.pdf` from the user data folder. That folder is filled when a PDF is opened in the reader, imported as a PDF, or downloaded by sync.
- Opened: the reader shows the PDF (`open-pdf-name` is the paper's title plus `.pdf`) with its saved highlights.
- Not opened: `reader-notice` says why, and nothing opens. "還沒有 PDF" when the paper has no PDF, "還沒同步到這台電腦" when the paper has a PDF that is not here yet, "書庫裡找不到這篇論文" for an unknown id.
- 閱讀器 with nothing open: under "選擇 PDF", "或從書庫開啟" lists up to eight library papers, newest first (`reader-shelf`, `reader-shelf-paper`). Clicking one uses the same call, so a PDF opened once opens again without the file picker.
- A quote jump to a paper that is not open uses the same call first (see [quote-jump.md](quote-jump.md)).

## How to get to it (user POV)

Open a PDF once, restart, open 閱讀器 and click it under 或從書庫開啟. Or open a PDF on computer A and sync; on computer B, sync, open 全部論文, click the paper, click "開始閱讀".

## Driving it with Playwright Electron

`pnpm verify --feature open-synced-pdf`. The driver makes a temporary shared sync folder and two profiles:

1. A opens `apps/desktop/e2e/fixtures/sample-paper.pdf` in the reader; the copy appears in A's `papers` folder; A syncs.
2. A restarts and goes to 閱讀器: `reader-shelf-paper` lists sample-paper; clicking it opens the PDF. Screenshot `open-synced-reader-shelf`.
3. B syncs: the paper is listed and its PDF is in B's `papers` folder.
4. The driver deletes B's copy, then clicks "開始閱讀": `reader-notice` says it has not synced to this computer and no reader frame opens. Screenshot `open-synced-not-here`.
5. B syncs again (the PDF comes back) and clicks "開始閱讀": the reader shows the PDF's text and the notice is gone. Screenshot `open-synced-opened`.

End state that proves it: six passing checks and the three screenshots.

## Gotchas

- The library screen remounts when you switch screens, so the paper has to be selected again before each "開始閱讀".
- The driver launches its own profiles; the harness's isolated user data check says nothing about this feature.
