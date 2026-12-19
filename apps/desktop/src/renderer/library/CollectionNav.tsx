import { useCallback, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import type { CollectionAction, CollectionOutcome } from "../../shared/collections-api";
import { Icon } from "../ui";
import { classes } from "../ui/classes";
import { collectionTree, visibleCollections } from "./collections";
import { addedMessage, deleteQuestion, paperDragType, readDraggedPapers } from "./folder-actions";
import { paperIdsUnder } from "./library-folder";
import { PopupMenu } from "./PopupMenu";

export type ChangeCollection = (action: CollectionAction) => Promise<CollectionOutcome>;

export interface CollectionNavProps {
  readonly collections: readonly LibraryCollectionRecord[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onChange?: ChangeCollection;
}

type Editing = { readonly kind: "create"; readonly parentId?: string } | { readonly kind: "rename"; readonly id: string };

interface MenuAt {
  readonly id: string;
  readonly x: number;
  readonly y: number;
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

function carriesPapers(event: DragEvent): boolean {
  return event.dataTransfer.types.includes(paperDragType);
}

function NameField(props: {
  readonly label: string;
  readonly initial: string;
  readonly depth: number | undefined;
  readonly error: string | null;
  readonly onSubmit: (name: string) => void;
  readonly onCancel: () => void;
}) {
  const [draft, setDraft] = useState(props.initial);
  const done = useRef(false);
  const finish = (submit: boolean): void => {
    if (done.current) {
      return;
    }
    const name = draft.trim();
    if (!submit || name.length === 0 || name === props.initial) {
      done.current = true;
      props.onCancel();
      return;
    }
    props.onSubmit(name);
  };
  return (
    <div
      className="collection-edit"
      style={{
        paddingLeft: `calc(${String(props.depth)} * var(--space-3) + 20px)`,
      }}
    >
      <input
        className="collection-edit-input"
        aria-label={props.label}
        aria-invalid={props.error !== null}
        value={draft}
        maxLength={100}
        autoFocus
        data-testid="nav-collection-name"
        onFocus={(event) => {
          event.target.select();
        }}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            finish(false);
          }
        }}
        onBlur={() => {
          finish(props.error === null);
        }}
      />
      {props.error === null ? null : (
        <p className="collection-edit-error" role="alert" data-testid="nav-collection-error">
          {props.error}
        </p>
      )}
    </div>
  );
}

export function CollectionNav({ collections, selectedId, onSelect, onChange }: CollectionNavProps) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const busy = useRef(false);
  const closeMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const open = new Set([...opened, ...ancestors(collections, selectedId)]);
  const setOpen = (id: string, value: boolean): void => {
    const next = new Set(open);
    if (value) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setOpened(next);
  };
  const nameOf = (id: string): string => collections.find((found) => found.id === id)?.name ?? "";

  const run = (action: CollectionAction, done: string, after?: () => void): void => {
    if (onChange === undefined || busy.current) {
      return;
    }
    busy.current = true;
    setError(null);
    void onChange(action).then((outcome) => {
      busy.current = false;
      if (outcome.ok) {
        setError(null);
        setStatus(done);
        after?.();
      } else {
        setError(outcome.message);
        setStatus("");
      }
    });
  };

  const startEdit = (next: Editing): void => {
    setError(null);
    setConfirming(null);
    setEditing(next);
  };
  const stopEdit = (): void => {
    setError(null);
    setEditing(null);
  };

  const submitName = (name: string): void => {
    if (editing === null) {
      return;
    }
    if (editing.kind === "create") {
      const parentId = editing.parentId;
      run(
        {
          kind: "create",
          name,
          ...(parentId === undefined ? {} : { parentId }),
        },
        `已新增「${name}」`,
        () => {
          if (parentId !== undefined) {
            setOpen(parentId, true);
          }
          setEditing(null);
        },
      );
    } else {
      run({ kind: "rename", id: editing.id, name }, `已改名為「${name}」`, () => {
        setEditing(null);
      });
    }
  };

  const dropPapers = (event: DragEvent, id: string): void => {
    setDropTarget(null);
    if (!carriesPapers(event)) {
      return;
    }
    event.preventDefault();
    const paperIds = readDraggedPapers(event.dataTransfer.getData(paperDragType));
    if (paperIds.length > 0) {
      run({ kind: "add", id, paperIds }, addedMessage(collections, id, paperIds.length));
    }
  };

  const nameField = (label: string, initial: string, depth: number | undefined): ReactNode => (
    <NameField key={label} label={label} initial={initial} depth={depth} error={error} onSubmit={submitName} onCancel={stopEdit} />
  );

  const rows = visibleCollections(collectionTree(collections), open).map((node) => {
    const active = node.id === selectedId;
    const expanded = open.has(node.id);
    const renaming = editing?.kind === "rename" && editing.id === node.id;
    const addingChild = editing?.kind === "create" && editing.parentId === node.id;
    return (
      <div key={node.id} className="collection-entry">
        <div
          className={classes("collection-row", dropTarget === node.id && "collection-row-drop", menu?.id === node.id && "collection-row-menu")}
          role="treeitem"
          aria-level={node.depth + 1}
          aria-selected={active}
          {...(node.children.length === 0 ? {} : { "aria-expanded": expanded })}
          style={{
            paddingLeft: `calc(${String(node.depth)} * var(--space-3))`,
          }}
          data-testid="nav-collection-row"
          data-collection-id={node.id}
          {...(onChange === undefined
            ? {}
            : {
                onContextMenu: (event) => {
                  event.preventDefault();
                  setMenu({
                    id: node.id,
                    x: event.clientX,
                    y: event.clientY,
                  });
                },
                onDragOver: (event) => {
                  if (carriesPapers(event)) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                    setDropTarget(node.id);
                  }
                },
                onDragLeave: (event) => {
                  if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
                    setDropTarget((current) => (current === node.id ? null : current));
                  }
                },
                onDrop: (event) => {
                  dropPapers(event, node.id);
                },
              })}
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
                setOpen(node.id, !expanded);
              }}
            >
              <Icon name={expanded ? "chevronDown" : "chevronRight"} size={14} />
            </button>
          )}
          {renaming ? (
            nameField(`「${node.name}」的新名稱`, node.name, undefined)
          ) : (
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
              <span className="nav-item-detail">{String(paperIdsUnder(collections, node.id).size)}</span>
            </button>
          )}
          {onChange === undefined || renaming ? null : (
            <button
              type="button"
              className="collection-more"
              aria-label={`「${node.name}」的選項`}
              aria-haspopup="menu"
              aria-expanded={menu?.id === node.id}
              data-testid="nav-collection-more"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                setMenu(menu?.id === node.id ? null : { id: node.id, x: box.left, y: box.bottom + 4 });
              }}
            >
              <Icon name="more" />
            </button>
          )}
        </div>
        {addingChild ? nameField(`「${node.name}」裡的新資料夾名稱`, "", node.depth + 1) : null}
        {confirming === node.id ? (
          <div className="collection-confirm" role="alertdialog" aria-label="刪除資料夾" data-testid="nav-collection-delete-confirm">
            <p className="collection-confirm-text">{deleteQuestion(collections, node.id)}</p>
            <div className="collection-confirm-actions">
              <button
                type="button"
                className="collection-confirm-delete"
                autoFocus
                data-testid="nav-collection-delete"
                onClick={() => {
                  const name = node.name;
                  run({ kind: "remove", id: node.id }, `已刪除「${name}」，論文還在書庫`, () => {
                    setConfirming(null);
                  });
                }}
              >
                刪除
              </button>
              <button
                type="button"
                className="collection-confirm-cancel"
                data-testid="nav-collection-delete-cancel"
                onClick={() => {
                  setConfirming(null);
                }}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  });

  const addingRoot = editing?.kind === "create" && editing.parentId === undefined;

  return (
    <>
      {collections.length === 0 ? (
        <p className="app-nav-empty" data-testid="nav-collections-empty">
          還沒有資料夾
        </p>
      ) : (
        <div className="collection-nav" role="tree" aria-label="資料夾" data-testid="nav-collections">
          {rows}
        </div>
      )}
      {addingRoot ? nameField("新資料夾名稱", "", 0) : null}
      {onChange === undefined || addingRoot ? null : (
        <button
          type="button"
          className="collection-new"
          data-testid="nav-collection-new"
          onClick={() => {
            startEdit({ kind: "create" });
          }}
        >
          <Icon name="plus" size={14} />
          新增資料夾
        </button>
      )}
      {editing === null && error !== null ? (
        <p className="collection-edit-error" role="alert" data-testid="nav-collection-error">
          {error}
        </p>
      ) : null}
      <p className="visually-hidden" aria-live="polite" data-testid="nav-collection-status">
        {status}
      </p>
      {menu === null ? null : (
        <PopupMenu
          label={`「${nameOf(menu.id)}」的選項`}
          x={menu.x}
          y={menu.y}
          testId="collection-menu"
          onClose={closeMenu}
          items={[
            {
              id: "new-child",
              label: "新增子資料夾",
              onSelect: () => {
                setOpen(menu.id, true);
                startEdit({ kind: "create", parentId: menu.id });
              },
            },
            {
              id: "rename",
              label: "重新命名",
              onSelect: () => {
                startEdit({ kind: "rename", id: menu.id });
              },
            },
            {
              id: "remove",
              label: "刪除…",
              danger: true,
              onSelect: () => {
                setEditing(null);
                setError(null);
                setConfirming(menu.id);
              },
            },
          ]}
        />
      )}
    </>
  );
}
