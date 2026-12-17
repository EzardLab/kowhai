import type { LibraryCollectionRecord } from "../../shared/bridge";

export interface CollectionNode {
  readonly id: string;
  readonly name: string;
  readonly paperIds: readonly string[];
  readonly depth: number;
  readonly children: readonly CollectionNode[];
}

const byName = new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" });

export function collectionTree(collections: readonly LibraryCollectionRecord[]): readonly CollectionNode[] {
  const known = new Set(collections.map((found) => found.id));
  const childrenOf = new Map<string | undefined, LibraryCollectionRecord[]>();
  for (const found of collections) {
    const parent = found.parentId !== undefined && found.parentId !== found.id && known.has(found.parentId) ? found.parentId : undefined;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), found]);
  }
  const placed = new Set<string>();
  const build = (parent: string | undefined, depth: number): CollectionNode[] =>
    [...(childrenOf.get(parent) ?? [])]
      .sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id))
      .flatMap((found) => {
        if (placed.has(found.id)) {
          return [];
        }
        placed.add(found.id);
        return [{ id: found.id, name: found.name, paperIds: found.paperIds, depth, children: build(found.id, depth + 1) }];
      });
  const roots = build(undefined, 0);
  const stranded = collections.filter((found) => !placed.has(found.id));
  if (stranded.length === 0) {
    return roots;
  }
  childrenOf.set(undefined, stranded);
  return [...roots, ...build(undefined, 0)].sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id));
}

export function visibleCollections(tree: readonly CollectionNode[], open: ReadonlySet<string>): readonly CollectionNode[] {
  return tree.flatMap((node) => [node, ...(open.has(node.id) ? visibleCollections(node.children, open) : [])]);
}

export function collectionPath(collections: readonly LibraryCollectionRecord[], id: string): readonly string[] {
  const byId = new Map(collections.map((found) => [found.id, found]));
  const path: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current.name);
    current = current.parentId === undefined ? undefined : byId.get(current.parentId);
  }
  return path;
}
