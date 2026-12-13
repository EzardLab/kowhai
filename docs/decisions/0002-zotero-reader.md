# 0002 zotero/reader is the PDF reader (go, no PDF.js fallback needed)

Date: 2026-12-13. Ezard chose zotero/reader first, with plain PDF.js as the fallback if it could not be made to work. Phase 0.3 checked it.

## Decision

Go. Kowhai shows PDFs with zotero/reader, the reader and annotator used by Zotero 7 and the Zotero web library. The PDF.js fallback is not built.

## What the proof showed

- zotero/reader at commit `3c40b932f7cdce17702a5c0927452b3ea6efa2dd` (2026-12-11), built as its `web` target (PDF.js 5.7.0 inside), runs unchanged in the sandboxed Electron renderer.
- The renderer loads it in an iframe from the app's own files (`zotero-reader/reader.html`), so it shares the renderer's origin over `file://` in the built app. Same origin is required: the reader's web entry reads `window.top`, and Kowhai calls `window.createReader` in the frame directly.
- A user picks a PDF, it opens with zotero/reader's toolbar and sidebar, a drag with the highlight tool creates a highlight, and the reader's `onSaveAnnotations` callback hands it to Kowhai as data (id, type, color, page, rectangles, quoted text, dates, author). `packages/reader-bridge` validates it with zod before the app sees it.
- Checked by `pnpm e2e` (`apps/desktop/e2e/read-pdf.spec.ts`) and `pnpm verify --feature read-pdf`. CI runs both on macOS, Windows and Linux.

## How it is wired

- `packages/reader-bridge/public/zotero-reader/`: the built reader, committed as is (about 12 MB, 240 files). Vite copies it into the renderer build. ESLint and dependency-cruiser skip it.
- `packages/reader-bridge/scripts/build-zotero-reader.sh`: rebuilds that folder from the pinned commit (clone, `npm ci`, `PDFJS_CONFIG=web bash pdfjs/build`, `webpack --config-name web`). To upgrade, change the commit in the script, run it, read the diff and write a new decision file.
- `packages/reader-bridge/src`: `openReader(frame, request)` starts the reader in the frame and turns its callbacks into typed events; `parseReaderAnnotations` is the zod boundary. No other package touches zotero/reader.
- The renderer may now import `@kowhai/reader-bridge` (dependency-cruiser rule `renderer-only-core-reader-bridge-and-shared`), and reader-bridge may not import Node modules (`reader-bridge-no-node`), because it runs in the sandboxed renderer.

## License

zotero/reader is AGPL-3.0. Kowhai is AGPL-3.0-only (see `LICENSE`), so shipping it is allowed. The built folder carries zotero/reader's `COPYING` and a `SOURCE.txt` naming the repository and commit, and the build script rebuilds it from public source.

## Why the built files are committed

Building zotero/reader runs its own npm install, a PDF.js gulp build and webpack, and downloads Zotero's English strings from GitHub. That takes a few minutes, needs bash (awkward on the Windows CI runner) and adds network steps to every CI run. Committing the output keeps CI and local setup unchanged. The cost is a large folder in git; if that starts to hurt, build it in CI with a cache instead.

## Not checked yet

- Opening real papers with many pages, scanned PDFs and password-protected PDFs.
- Keeping annotations: they are only shown in a list for now. Storing them in Yjs (core) and the W3C annotation mapping come in phase 1.
- Zotero's trademark: the reader's own page title says "Zotero Reader". Kowhai does not call itself Zotero; check Zotero's trademark page before a public release.
- Links inside PDFs do nothing yet; opening them in the system browser needs a main-process handler.
