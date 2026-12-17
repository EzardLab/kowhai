import type { LibraryCollectionRecord } from "../../shared/bridge";
import { collectionPath, collectionTree, visibleCollections } from "./collections";

export const paperDragType = "application/x-kowhai-papers";

export function encodeDraggedPapers(paperIds: readonly string[]): string {
  return paperIds.join("\n");
}

export function readDraggedPapers(data: string): readonly string[] {
  return data
    .split("\n")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

export function descendantIds(collections: readonly LibraryCollectionRecord[], id: string): readonly string[] {
  const found: string[] = [];
  const seen = new Set([id]);
  let parents = [id];
  while (parents.length > 0) {
    const children = collections.filter((child) => child.parentId !== undefined && parents.includes(child.parentId) && !seen.has(child.id));
    for (const child of children) {
      seen.add(child.id);
      found.push(child.id);
    }
    parents = children.map((child) => child.id);
  }
  return found;
}

export function deleteQuestion(collections: readonly LibraryCollectionRecord[], id: string): string {
  const name = collections.find((found) => found.id === id)?.name ?? "";
  const inside = descendantIds(collections, id).length;
  const children = inside === 0 ? "" : `裡面 ${String(inside)} 個子資料夾也會一起刪掉。`;
  return `刪除「${name}」？${children}論文會留在書庫。`;
}

export interface FolderChoice {
  readonly id: string;
  readonly label: string;
  readonly depth: number;
  readonly holdsPaper: boolean;
}

export function folderChoices(collections: readonly LibraryCollectionRecord[], paperId: string): readonly FolderChoice[] {
  const tree = collectionTree(collections);
  const everyId = new Set(collections.map((found) => found.id));
  return visibleCollections(tree, everyId).map((node) => ({
    id: node.id,
    label: node.name,
    depth: node.depth,
    holdsPaper: node.paperIds.includes(paperId),
  }));
}

export function folderLabel(collections: readonly LibraryCollectionRecord[], id: string): string {
  return collectionPath(collections, id).join(" / ");
}

export function addedMessage(collections: readonly LibraryCollectionRecord[], id: string, count: number): string {
  const what = count === 1 ? "論文" : ` ${String(count)} 篇論文`;
  return `已把${what}加入「${folderLabel(collections, id)}」`;
}
