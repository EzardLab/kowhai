<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/kowhai-lockup-dark.svg">
    <img src="docs/brand/kowhai-lockup.svg" alt="Kowhai" height="64">
  </picture>
</p>

<h3 align="center">A desktop paper library where people and AI agents read, annotate and review papers together.</h3>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-1F3B2D" alt="License: AGPL-3.0-only"></a>
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-1F3B2D" alt="Platforms: macOS, Windows and Linux">
  <img src="https://img.shields.io/badge/status-early%20preview-F2B705" alt="Status: early preview">
</p>

<p align="center">
  <a href="#download"><b>Download</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#use-it-with-claude-code">Claude Code</a> ·
  <a href="#development">Development</a> ·
  <a href="#中文簡介">中文簡介</a>
</p>

<p align="center">
  <img src="docs/assets/readme/library.png" alt="The Kowhai library: an icon rail, a folder tree imported from Zotero, and a sortable list of papers" width="900">
</p>

## Why Kowhai

Reference managers were built for one person reading alone. Kowhai is built for reading with an AI agent beside you: you keep the library, the highlights and the notes, the agent works through the same library with your own Claude Code subscription, and nothing it proposes changes your library until you accept it.

The two kōwhai flowers in the logo are the idea: the gold one is you, the ivory one is the agent, reading the same paper.

## Features

### Read and annotate

- **The Zotero PDF reader** ([zotero/reader](https://github.com/zotero/reader)) inside the app: highlights, underlines, sticky notes, text boxes, image areas and ink.
- **Annotation panel** beside the PDF: jump to a highlight, recolour it, comment on it or delete it.
- **Picks up where you left off**: each paper reopens on its page, zoom and layout, also after a restart.
- **Room to read**: single or two-page view, a reading mode that hides everything but the PDF (Ctrl+Shift+F, ⌘⇧F on macOS), and a layout that still works in a narrow window.
- **Highlights that survive a changed PDF**: a highlight whose text moved can be found again and moved to the right place.

### Organise

- **Import from Zotero** through a local export: BibTeX, CSL JSON or Zotero RDF. An RDF export keeps your Zotero folders, and one made with "Export Files" brings the PDFs along.
- **Add papers by DOI or arXiv id**. Metadata always comes from doi.org, never from an AI.
- **Folders** you can create, rename, delete and nest, with drag and drop and a right-click menu.
- **A compact, sortable list** that handles hundreds of papers.
- **Notes on each paper** with a rich-text editor. Quote a highlight into a note, then jump from the quote back to its page in the PDF.

### Sync and keep

- **Google Drive sync** between your own computers. Kowhai asks only for the `drive.file` permission, so it sees only the files it made. Your PDFs are kept as readable files in a `Kowhai` folder in your Drive.
- **Works offline**: the library is a [Yjs](https://yjs.dev) document, so edits made on two computers while offline merge when they sync.
- **Versions**: automatic and named snapshots of the library, with a way back to any of them.
- **Export to a plain folder** in a [documented format](docs/export-format.md), committed with git, so your data is never locked in.

### Work with AI agents

- **Your own Claude Code**: Kowhai calls the `claude` command on your computer, so the agent runs on your own subscription and no account is shared.
- **Folder suggestions**: Claude Code can read your library and propose which folder each paper belongs in. Each proposal waits under 待確認 › 資料夾變更 until you accept or reject it.
- **A CLI and an MCP server** for agents: list, search and propose, but never accept. See [Use it with Claude Code](#use-it-with-claude-code).

The interface is in Traditional Chinese for now.

<p align="center">
  <img src="docs/assets/readme/reader.png" alt="Reading a PDF in Kowhai: two highlights in the PDF and their cards in the annotation panel" width="900">
</p>

## Status

Kowhai is an early preview built by one person for their own reading. Expect rough edges, and keep a Zotero export of anything you care about.

Built but on hold while reading and sync are polished:

- **Find papers on a topic**: an agent searches the web and every paper it finds waits for you to add or reject it.
- **Review agent claims**: an agent writes claims about a paper with quotes, the quotes are checked against the PDF, and you confirm, edit or reject each claim.

Planned, not built yet:

- Code-signed installers and automatic updates.
- Sharing a library with other people.
- A chat sidebar for asking Claude Code about the paper you are reading.
- Phones and tablets.

## Download

Installers for macOS (Apple silicon and Intel), Windows and Linux are on the [Releases](https://github.com/EzardLab/kowhai/releases) page. `SHA256SUMS.txt` lists a checksum for each file.

| System | File |
| --- | --- |
| macOS | `kowhai-<version>-mac-universal.dmg` |
| Windows (64-bit) | `kowhai-<version>-win-x64.exe` |
| Linux (64-bit) | `kowhai-<version>-linux-x86_64.AppImage` |

The installers are **not code-signed** yet, so your computer warns you the first time you open Kowhai:

- **macOS**: drag Kowhai to Applications. The first time you open it, macOS blocks it: open System Settings › Privacy & Security, click Open Anyway next to Kowhai, then confirm. If macOS says the app is damaged, run `xattr -cr /Applications/Kowhai.app` in Terminal.
- **Windows**: when SmartScreen says it protected your PC, choose More info, then Run anyway.
- **Linux**: run `chmod +x kowhai-*.AppImage` and open it. Some distributions need `libfuse2` first.

To keep your Zotero folders, export your library from Zotero as **Zotero RDF**, tick **Export Files** to bring the PDFs too, and pick the `.rdf` file on Kowhai's 匯入 screen.

## Use it with Claude Code

While Kowhai is open, agents reach the library through a local socket, with a token that only your user account can read. From a clone of this repository, after `pnpm install`, add Kowhai to [Claude Code](https://claude.com/claude-code) as an MCP server:

```sh
claude mcp add kowhai -- npx tsx <path-to-kowhai>/tools/library-cli/src/index.ts mcp
```

Then ask Claude Code to sort your papers into folders. It gets five tools: `list_papers`, `search_papers`, `list_folders`, `pending_folder_suggestions` and `propose_folder_suggestions`. There is no tool to accept a suggestion: that stays with you, in the app.

The same calls are a command line tool, with `--json` output for scripts:

```sh
pnpm --filter @kowhai/library-cli start papers search "thermal striping"
pnpm --filter @kowhai/library-cli start folders list --json
pnpm --filter @kowhai/library-cli start classify propose suggestions.json
```

## Development

You need Node.js 22 or newer and pnpm 10 (`corepack enable` sets it up).

```sh
git clone https://github.com/EzardLab/kowhai.git
cd kowhai
pnpm install
pnpm --filter @kowhai/desktop dev    # run the app
```

| Command | What it does |
| --- | --- |
| `pnpm check` | Typecheck, lint, dependency boundaries, unit and property tests |
| `pnpm build && pnpm e2e` | Build the app and run the Playwright Electron tests |
| `pnpm verify` | Launch the built app, drive every feature and save screenshots and a report in `verify-artifacts/` |
| `pnpm package` | Make an unsigned installer for the computer you are on |

On Linux without a screen, run `pnpm e2e` and `pnpm verify` under `xvfb-run -a`. Google sign-in needs `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in the shell; without them the app works with sync turned off.

How the code fits together:

| Path | What lives there |
| --- | --- |
| [`packages/core`](packages/core) | Data types, Yjs structures and every write to the library |
| [`packages/sync`](packages/sync) | Sync through a folder or Google Drive |
| [`packages/importer`](packages/importer) | Zotero exports, DOI and arXiv lookups, duplicate checks |
| [`packages/reader-bridge`](packages/reader-bridge) | The wrapper around zotero/reader |
| [`packages/agent-runner`](packages/agent-runner) | Runs `claude -p` and checks what it returns |
| [`packages/versions`](packages/versions) | Versions and export |
| [`apps/desktop`](apps/desktop) | The Electron app: main process, preload bridge and React interface |
| [`tools/library-cli`](tools/library-cli) | The CLI and MCP server for agents |

More reading:

- [CLAUDE.md](CLAUDE.md): the full map and how work is done here, for people and agents alike.
- [docs/feature-map.md](docs/feature-map.md): every feature, where it is on screen and how it is tested.
- [docs/decisions](docs/decisions): every decision and why it was made.
- [docs/packaging.md](docs/packaging.md): how installers and releases are made.

## Contributing

Kowhai does not take outside pull requests for now; only the project owner contributes. Bug reports and ideas are welcome as [issues](https://github.com/EzardLab/kowhai/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) for why and for what will change when contributions open.

## Acknowledgements

Kowhai stands on [zotero/reader](https://github.com/zotero/reader) and [PDF.js](https://mozilla.github.io/pdf.js/) for reading, [Yjs](https://yjs.dev) for merging edits, [Tiptap](https://tiptap.dev) for notes, [Citation.js](https://citation.js.org) for importing, [isomorphic-git](https://isomorphic-git.org) for exports and [Electron](https://www.electronjs.org) for the app. Annotations are anchored by their words with the W3C TextQuoteSelector, the same approach [Hypothesis](https://web.hypothes.is) uses.

## License

Kowhai is licensed under the GNU Affero General Public License, version 3 only ([AGPL-3.0-only](LICENSE)).

## 中文簡介

Kowhai 是一個桌面論文庫，讓人和 AI agent 一起閱讀、標註和整理論文。

- **閱讀與標註**：內建 Zotero 的 PDF 閱讀器，支援螢光標記、文字框、圖片區塊和手寫，重新開啟時回到上次的頁面。
- **整理**：從 Zotero 匯出檔（BibTeX、CSL JSON、Zotero RDF）匯入，保留資料夾，也能一起帶進 PDF；可用 DOI 或 arXiv 編號加入論文；每篇論文都有筆記。
- **同步**：透過自己的 Google 雲端硬碟在多台電腦間同步，離線編輯也能合併；可存版本，也能匯出成公開格式的資料夾。
- **AI agent**：用你自己的 Claude Code 訂閱，透過 CLI 或 MCP 讀取書庫並建議資料夾分類；所有建議都要你在「待確認」裡同意後才會生效。

安裝檔在 [Releases](https://github.com/EzardLab/kowhai/releases) 頁面，目前尚未簽章，第一次開啟時請依上方 [Download](#download) 的步驟允許執行。目前不接受外部 pull request，歡迎用 [issues](https://github.com/EzardLab/kowhai/issues) 回報問題或提出想法。
