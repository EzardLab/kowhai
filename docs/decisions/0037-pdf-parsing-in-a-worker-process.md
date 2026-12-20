# 0037 PDFs are parsed in a utility process, not in Electron main

Date: 2026-12-20.

## Problem

Kowhai reads PDFs from anywhere: the file picker, drag and drop, Zotero exports, and soon automatic downloads. Electron main parsed them itself with pdf.js 6.5 (`packages/agent-runner/src/pdf-pages.ts`) for the claims job, related papers, PDF import and attach, and the PDF text search in pull request #188 reads them the same way. Main has every right Kowhai has: the library, the Google tokens, the agent socket, the terminals, the user's files and the network. A pdf.js bug in main, like CVE-2024-4367 (code run from a crafted font in pdf.js before 4.2), would hand all of that to whoever made the PDF. A crafted PDF that only hangs or eats memory would freeze or kill the whole app.

The reader (zotero/reader's pdf.js 5.7 in a sandboxed, context-isolated renderer) is less exposed and already sets `isEvalSupported` to false; it is not changed here.

## Decision

1. **pdf.js gets less to work with.** `pdfDocumentOptions` turns off font faces, system fonts, XFA forms, worker fetches, WebAssembly, OffscreenCanvas and ImageDecoder, and gives no URLs for fonts, CMaps or wasm. pdf.js 6.5 has no `isEvalSupported` option any more because it no longer compiles code at run time; a test fails if a later pdf.js build has `eval`, `new Function` or that option again, so the upgrade has to look at it.
2. **Main never parses a PDF.** `PdfParseClient` (`apps/desktop/src/main/pdf-parse-client.ts`) sends the bytes to an Electron `utilityProcess` started from `pdf-worker-process.ts` (built as `out/main/pdf-worker.js`) and gets back the page texts, the page count or a typed error. The worker gets only bytes: no IPC to the window, no library, no agent socket, no file paths, and an environment with nothing but `SystemRoot`/`WINDIR`, the temp folder and locale (`pdf-worker-env.ts`), so no OAuth secrets or tokens. It removes `fetch`, `WebSocket`, `EventSource` and `XMLHttpRequest` before loading pdf.js.
3. **Limits.** Main refuses a file over 200 MB or one without `%PDF` in its first kilobyte (where PDF readers look for the header) before starting the worker, and the worker checks again. The 2000 page limit stays. One parse may take 30 seconds and the worker 1.5 GB of memory (checked every half second through `app.getAppMetrics`, with a 1 GB V8 heap); past either, main kills the worker and returns `timed-out` or `out-of-memory`. A worker that exits or answers with anything other than a well-formed reply to the question it was asked (`boundaries/pdf-worker-messages.ts`) is killed and reported as `crashed`. The next PDF starts a fresh worker. PDFs are parsed one at a time, and an idle worker stops after 30 seconds.
4. **Callers do not change.** `pdfPageReader` turns the client into the same `readPages` and `readPageCount` functions the claims job, related papers, import, attach and search already take; a failure throws `PdfReadFailure` with the typed reason and a Chinese message.
5. **Checked by tools.** ESLint `no-restricted-imports` and dependency-cruiser `main-parses-pdfs-only-in-the-pdf-worker` stop any file in `apps/desktop/src/main` other than the worker entry, its handler and test helpers from importing pdf.js, `@kowhai/agent-runner/pdf-pages` or the handler; `main-process-never-loads-pdfjs` fails if anything `index.ts` loads reaches pdf.js. The PDF functions left the `@kowhai/agent-runner` index for the `@kowhai/agent-runner/pdf-pages` subpath so the index can no longer carry pdf.js into main.

## What this does not do

- The utility process is not an operating-system sandbox. Electron runs utility processes with Node, so code that breaks out of pdf.js there still runs as the user and could open files or sockets. What it loses compared with main is the library, the tokens, the window and the agent socket, and a crash or hang costs one PDF instead of the app. A Chromium-sandboxed hidden renderer, or an OS sandbox around the worker, would close that gap; it is a follow-up.
- The agent's `kowhai-library` command (`tools/library-cli`) reads PDFs in its own process, which runs with the agent's rights, not main's. It keeps the hardened options but no worker.
- The reader keeps zotero/reader's own pdf.js and settings.

## What this costs

- Starting the worker takes a moment the first time a PDF is read after 30 idle seconds.
- Bytes are copied once to the worker. A 200 MB file means 200 MB more memory for a moment.
