import type { LibraryFolder } from "./library-folder";

export interface LibraryView {
  readonly folder: string;
  readonly query: string;
  readonly selectedId: string | null;
}

export function folderKey(folder: LibraryFolder): string {
  return folder.kind === "collection" ? folder.id : folder.kind;
}

export function freshView(folder: LibraryFolder): LibraryView {
  return { folder: folderKey(folder), query: "", selectedId: null };
}

export function viewOf(view: LibraryView, folder: LibraryFolder): LibraryView {
  return view.folder === folderKey(folder) ? view : freshView(folder);
}
