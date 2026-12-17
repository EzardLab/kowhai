import { useState } from "react";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import { collectionTree, visibleCollections } from "./collections";

export interface CollectionNavProps {
  readonly collections: readonly LibraryCollectionRecord[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}

function ancestors(collections: readonly LibraryCollectionRecord[], id: string | null): ReadonlySet<string> {
  const byId = new Map(collections.map((found) => [found.id, found]));
  const found = new Set<string>();
  let parent = id === null ? undefined : byId.get(id)?.parentId;
  while (parent !== undefined && !found.has(parent)) {
    found.add(parent);
    parent = byId.get(parent)?.parentId;
  }
  return found;
}

export function CollectionNav({ collections, selectedId, onSelect }: CollectionNavProps) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  if (collections.length === 0) {
    return (
      <p className="app-nav-empty" data-testid="nav-collections-empty">
        還沒有收藏集
      </p>
    );
  }
  const open = new Set([...opened, ...ancestors(collections, selectedId)]);
  const toggle = (id: string): void => {
    const next = new Set(open);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setOpened(next);
  };
  return (
    <div className="collection-nav" role="tree" aria-label="收藏集" data-testid="nav-collections">
      {visibleCollections(collectionTree(collections), open).map((node) => {
        const active = node.id === selectedId;
        const expanded = open.has(node.id);
        return (
          <div
            key={node.id}
            className="collection-row"
            role="treeitem"
            aria-level={node.depth + 1}
            aria-selected={active}
            {...(node.children.length === 0 ? {} : { "aria-expanded": expanded })}
            style={{ paddingLeft: `calc(${String(node.depth)} * var(--space-3))` }}
          >
            {node.children.length === 0 ? (
              <span className="collection-toggle-spacer" />
            ) : (
              <button
                type="button"
                className="collection-toggle"
                aria-label={expanded ? `收起 ${node.name}` : `展開 ${node.name}`}
                data-testid="nav-collection-toggle"
                onClick={() => {
                  toggle(node.id);
                }}
              >
                {expanded ? "▾" : "▸"}
              </button>
            )}
            <button
              type="button"
              className={active ? "nav-item nav-item-active" : "nav-item"}
              aria-current={active ? "page" : undefined}
              title={node.name}
              data-testid="nav-collection"
              data-collection-id={node.id}
              onClick={() => {
                onSelect(node.id);
              }}
            >
              <span className="nav-item-label">{node.name}</span>
              <span className="nav-item-detail">{String(node.paperIds.length)}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
