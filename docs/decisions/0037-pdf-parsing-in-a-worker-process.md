# 0037 PDFs are parsed in a utility process, not in Electron main

Date: 2026-12-20.

## Problem

Kowhai reads PDFs from anywhere: the file picker, drag and drop, Zotero exports, and soon automatic downloads. Electron main parsed them itself with pdf.js 6.5 (`packages/agent-runner/src/pdf-pages.ts`) for the claims job, related papers, PDF import and attach; the PDF text search in pull request #188 uses the same reader. Main has every right Kowhai has: the library, the Google tokens, the agent socket, the terminals, the user's files and the network. A pdf.js bug in main, like CVE-2024-4367 (code run from a crafted font in pdf.js before 4.2), would hand all of that to whoever made the PDF. A crafted PDF that only hangs or eats memory would freeze or kill the whole app.

The reader (zotero/reader's pdf.js 5.7 in a sandboxed, context-isolated renderer) is less exposed and already sets `isEvalSupported` to false; it is not changed here.

## Decision

1. **pdf.js gets less to work with.** `pdfDocumentOptions` turns off font faces, system fonts, XFA forms, worker fetches, WebAssembly, OffscreenCanvas and ImageDecoder, and gives no URLs for fonts, CMaps or wasm. pdf.js 6.5 has no `isEvalSupported` option any more because it no longer compiles code at run time; a test fails if a later pdf.js build has `eval`, `new Function` or that option again, so the upgrade has to look at it.
2. **Main never parses a PDF.** `PdfParseClient` (`apps/desktop/src/main/pdf-parse-client.ts`) sends the bytes to an Electron `utilityProcess` started from `pdf-worker-process.ts` (built as `out/main/pdf-worker.js`) and gets back the page texts, the page count or a typed error. The worker gets only bytes: no IPC to the window, no library, no agent socket, no file paths, and an environment with nothing but `SystemRoot`/`WINDIR`, the temp folder and locale (`pdf-worker-env.ts`), so no OAuth secrets or tokens. Its first module (`pdf-worker-offline.ts`, imported before anything else) removes `fetch`, `WebSocket`, `EventSource` and `XMLHttpRequest`, so pdf.js loads without them.
3. **Limits.** Main refuses a file over 200 MB or one without `%PDF` in its first kilobyte (where PDF readers look for the header) before starting the worker, and the worker checks again. The 2000 page limit stays. One parse may take 30 seconds and the worker 1.5 GB of memory (checked every half second through `app.getAppMetrics`, with a 1 GB V8 heap); past either, main kills the worker and returns `timed-out` or `out-of-memory`. Main takes at most 2000 pages, 1 million characters a page and 50 million in all from a reply (more is the typed error `too-much-text`) and cuts error messages to 1000 characters, so a tiny compressed PDF cannot flood main with text. A worker that exits or answers with anything other than a well-formed reply to the question it was asked (`boundaries/pdf-worker-messages.ts`) is killed and reported as `crashed`. The next PDF starts a fresh worker. PDFs are parsed one at a time, and an idle worker stops after 30 seconds.
4. **What main does with the text stays cheap.** `pdfIdentifiers` (`packages/importer/src/pdf-import.ts`), which runs in main on the first two pages for PDF import, searches only the first 50 000 characters of each page, and its DOI patterns stop after 300 characters, so no page text can make their backtracking take long.
5. **Callers do not change.** `pdfPageReader` turns the client into the same `readPages` and `readPageCount` functions the claims job, paper summaries, related papers, import, attach and search already take; a failure throws `PdfReadFailure` with the typed reason and a Chinese message.
6. **Checked by tools.** ESLint `no-restricted-imports` and dependency-cruiser `main-parses-pdfs-only-in-the-pdf-worker` stop any file in `apps/desktop/src/main` other than the worker entry, its handler and test helpers from importing pdf.js, `@kowhai/agent-runner/pdf-pages` or the handler; `main-process-never-loads-pdfjs` fails if anything `index.ts` loads reaches pdf.js. The PDF functions left the `@kowhai/agent-runner` index for the `@kowhai/agent-runner/pdf-pages` subpath so the index can no longer carry pdf.js into main.

## What this does not do

- **The worker is not a sandbox.** It runs full Node as the same operating-system user as Kowhai. A code-execution bug in pdf.js would still let a crafted PDF read everything under the app's `userData` folder (`agent-socket.json` with the agent socket token, the library files, and on Windows the DPAPI-sealed Google refresh token, which any process of that user can unseal), read the user's other files, and use the network: deleting `fetch` and friends only stops pdf.js itself, not code that reaches `require("node:net")`. Only the secrets held in main's memory and main's Electron APIs (windows, IPC, `safeStorage`) are out of its reach.
- The real gain today is isolation of crashes, hangs and memory use (a bad PDF costs one parse, not the app), a hardened pdf.js, typed limits, and one narrow seam (`PdfWorkerChild`, bytes in, validated reply out) where a real sandbox can go.
- **Follow-up for a real sandbox:** run `answerPdfRequest` in a hidden `BrowserWindow` with `sandbox: true`, `contextIsolation: true`, no preload and no Node, in its own session partition whose `webRequest` cancels every request, and pass bytes and replies over a `MessagePort`, still checked by `parsePdfWorkerReply`. Electron's `utilityProcess` has no sandbox option, and Node's `--permission` flag is not a security boundary, so neither closes the gap.
- The agent's `kowhai-library` command (`tools/library-cli`) reads PDFs in its own process, which runs with the agent's rights, not main's. It keeps the hardened options but no worker.
- The reader keeps zotero/reader's own pdf.js and settings.

## What this costs

- Starting the worker takes a moment the first time a PDF is read after 30 idle seconds.
- Bytes are copied once to the worker. A 200 MB file means 200 MB more memory for a moment.
