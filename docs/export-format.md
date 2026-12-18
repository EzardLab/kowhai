# Library export folder

Kowhai can write the whole library as plain files, so it can always be read without the app: in any editor, in git, or by another reference manager. The format is `kowhai-library-folder`, version 1. `exportLibrary` in `packages/versions` writes it and `checkExportFolder` checks it.

```
kowhai-export.json        format name and version, every paper's id, folder and citation key, every member's folder
members.json              the members: id, name, colour, when they joined
library.json              every paper as CSL JSON; each item's id is its citation key
library.bib               every paper as BibTeX, with the same citation keys
README.md                 a table of titles, citation keys and folders
papers/<paper>/
  metadata.json           id, citation key, CSL JSON, DOI, arXiv id, who added it and when, the found paper it came from
  pdf.json                SHA-256, Drive file id and page count of the paper's PDF (only when it has one)
  notes.md                the paper's note as Markdown (only when it has one)
  claims.yaml             claims a member verified, with who verified them and when (only when there are some)
  annotations/<member>.yaml   that member's highlights, underlines, notes, text boxes, image areas and ink strokes on the paper, with their replies
```

What it leaves out on purpose:

- Claims and found papers an agent proposed that nobody has verified, and those a member rejected. Agent work counts only once a person confirms it (decision [0007](decisions/0007-v1-scope.md)).
- Other members' private annotations. The export holds what the member who exports can see.
- Agent jobs. Each verified claim keeps its `jobId`.
- The PDF files themselves. `pdf.json` names the file by its SHA-256 and Drive id.
- Page text (`fulltext.md` in the plan). It comes when #2 stores page text in the library.

A paper's folder is named after its citation key (`papers/shih2024digital/`), so the folder tree reads like the library. When a paper's author, year or title changes, its key and folder change with it, and git shows a rename. A member's folder is the member's name in ASCII letters and digits (`ezard-shih`); a name with none, like `梅`, uses the member id. Two names that differ only in case never share a folder, so the export works on macOS and Windows.

The same library always gives the same bytes, so a git commit of a new export shows only what changed.

`library.bib` keeps the title's capitals by putting braces around words that have them (`{AlphaFold}`), so BibTeX styles that change case do not lower them. A thesis whose genre says master's (or 碩士) is `@mastersthesis`, other theses `@phdthesis`; the CSL place goes in `address`, the month of the issued date in `month` (`month = may`) and the accessed date in `urldate` (`2026-03-09`). The DOI keeps the case the source wrote it in; the library compares DOIs in lower case, since DOIs ignore case. `notes.md` follows CommonMark: bold, italic and strikethrough that start or end with punctuation, as often in Chinese, are written as `<strong>`, `<em>` and `<del>`, and a paragraph that starts with `#`, `-`, `>` or `1.` is escaped so it stays a paragraph.

Citation keys are the first author's family name, the year and the first word of the title that is not a short word like "the", in ASCII (`shih2024digital`). Papers that would share a key get `a`, `b`, `c`. Chinese names and titles are written in pinyin with pinyin-pro (MIT): the family name read as a surname (`曾` is `zeng`, `單` is `shan`), and for a title with no Latin word, its first two characters (`李航, 統計學習方法, 2012` is `li2012tongji`). Title characters take their most common reading, so a traditional character with several readings can come out with the other one. A paper with no author starts with the first title word and then the year (`pytorch2025`); with no title word at all, it is `paper` and the year.

## From the command line

`tools/library-cli` exports and checks without the app:

```sh
pnpm --filter @kowhai/library-cli start export <sync folder> <out folder> [--as <member id>]
pnpm --filter @kowhai/library-cli start export-check <out folder>
```

`export` reads the `device-*.kowhai` files of a sync folder without writing to it, so it is safe on a folder another computer syncs. It writes only into an empty folder or one that already has `kowhai-export.json`, runs the same check as the app, and commits the folder with isomorphic-git when something changed. With more than one member in the library it needs `--as`, because private annotations are exported for that member only. `export-check` runs `checkExportFolder` on a folder on disk, lists every problem and the folder's git commits, and exits with 1 when the check fails, so agents and CI can use it.
