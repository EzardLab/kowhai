# Organising folders in Kowhai

Folders (Zotero's collections) can be made and filled inside Kowhai, not only by importing a Zotero RDF export. Every change goes through the core write functions (`createPaperCollection`, `renamePaperCollection`, `removePaperCollection`, `addToPaperCollection`, `removeFromPaperCollection`), so it syncs like the rest of the library and changes made on two computers before a sync all arrive.

## Sub-features

- New folder: `nav-collection-new` (＋ 新增資料夾) in the 資料夾 column on the library screen opens a name box (`nav-collection-name`). Enter saves, Escape or an empty box cancels. A name already used at that level shows `nav-collection-error` ("這一層已經有叫「…」的資料夾") and keeps the box open.
- Folder menu: right-click a folder row (`nav-collection-row`) or press its `nav-collection-more` (⋯, shown on hover and focus) for `collection-menu` with 新增子資料夾, 重新命名 and 刪除…. The menu works with the arrow keys and Escape.
- New subfolder: opens the parent and a name box under it.
- Rename: the folder's label turns into the name box. The library title follows the new name.
- Delete: `nav-collection-delete-confirm` asks first and says how many subfolders go with it and that the papers stay in the library; `nav-collection-delete` deletes, `nav-collection-delete-cancel` keeps it.
- Put a paper in a folder: drag a paper row (`[data-paper-id]`, draggable) onto a folder row in the 資料夾 column (the row gets a dashed outline while it is a drop target), or right-click the paper for `paper-menu`, which lists every folder in tree order under 加入資料夾; folders that already hold the paper are ticked and greyed.
- Take a paper out: while a folder is open, the paper's right-click menu starts with 移出「folder」. The paper stays in the library. A parent folder also lists its subfolders' papers; 移出 shows only for papers put directly in the open folder.
- Feedback: the 資料夾 column announces its changes in `nav-collection-status` (screen readers); the paper menu shows `paper-folder-message` at the bottom for four seconds (an error stays until the next change).
- The sample library (`#/library?sample`) is read only: no ＋, no menus, no dragging.

## How to get to it (user POV)

Click ＋ 新增資料夾 in the 資料夾 column on the library screen and type a name. Drag papers from 全部論文 onto the folder, or right-click a paper and pick the folder. Right-click a folder (or its ⋯) to add a subfolder, rename it or delete it.

## Driving it with Playwright Electron

`pnpm verify --feature folder-organizing`. The driver launches two profiles that share a sync folder (`KOWHAI_SYNC_FOLDER`). Profile A imports `packages/importer/test/fixtures/zotero/library.json` (20 papers), makes "Reading list" and its subfolder "This week", drags "Deep learning" onto "This week", adds "Attention Is All You Need" to "Reading list" from the right-click menu, renames "Reading list" to "To read", opens it and expects both papers, takes "Deep learning" out of "This week" and drags it back, then syncs. Profile B syncs and must show "To read" with two papers and "This week" with one. Then A makes "From A", B makes "From B", A deletes "To read" (and with it "This week"), and both sync until both show "From A|From B" and all 20 papers.

`pnpm e2e` runs `apps/desktop/e2e/folders.spec.ts`: the same steps on a seeded three-paper library, the duplicate-name error, the ⋯ button, and a second test where two profiles make folders before syncing.

End state that proves it: ten passing checks; `folders-parent.png` shows "To read" listing its subfolder's paper too, `folders-paper-menu.png` shows the right-click menu with the two folders indented, `folders-sidebar.png` the tree with "To read / This week" open, `folders-delete.png` the delete question, `folders-other-computer.png` profile B after the merge.

## Gotchas

- Playwright's `dragTo` drives the HTML drag and drop events in Electron; the drop carries the paper ids as `application/x-kowhai-papers`.
