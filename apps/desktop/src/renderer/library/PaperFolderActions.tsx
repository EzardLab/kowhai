import { useCallback, useState, type ReactNode } from "react";
import { citationMenuItems, copyCitation } from "../citations/citation-messages";
import { usePassingMessage } from "../hooks/use-passing-message";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import type { ChangeCollection } from "./CollectionNav";
import { addedMessage, encodeDraggedPapers, folderChoices, folderLabel, paperDragType } from "./folder-actions";
import { PopupMenu, type PopupMenuItem } from "./PopupMenu";

export interface PaperFolderActionsProps {
  readonly collections: readonly LibraryCollectionRecord[];
  readonly viewingId: string | null;
  readonly onChange: ChangeCollection;
  readonly children: ReactNode;
}

interface MenuAt {
  readonly paperId: string;
  readonly x: number;
  readonly y: number;
}

function paperIdAt(target: EventTarget | null): string | undefined {
  if (!(target instanceof Element)) {
    return undefined;
  }
  return target.closest<HTMLElement>("[data-paper-id]")?.dataset["paperId"];
}

export function PaperFolderActions({ collections, viewingId, onChange, children }: PaperFolderActionsProps) {
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [message, setMessage] = usePassingMessage(4000);
  const closeMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const run = (action: Parameters<ChangeCollection>[0], done: string): void => {
    setMessage(null);
    void onChange(action).then((outcome) => {
      setMessage(outcome.ok ? { text: done, failed: false } : { text: outcome.message, failed: true });
    });
  };

  const items = (paperId: string): readonly PopupMenuItem[] => {
    const viewing = viewingId === null ? undefined : collections.find((found) => found.id === viewingId);
    const takeOut: PopupMenuItem[] =
      viewing !== undefined && viewing.paperIds.includes(paperId)
        ? [
            {
              id: "take-out",
              label: `移出「${viewing.name}」`,
              onSelect: () => {
                run(
                  { kind: "take-out", id: viewing.id, paperIds: [paperId] },
                  `已把論文移出「${folderLabel(collections, viewing.id)}」，論文還在書庫`,
                );
              },
            },
          ]
        : [];
    const add = folderChoices(collections, paperId).map(
      (choice): PopupMenuItem => ({
        id: choice.id,
        label: choice.label,
        depth: choice.depth,
        section: "加入資料夾",
        checked: choice.holdsPaper,
        disabled: choice.holdsPaper,
        onSelect: () => {
          run({ kind: "add", id: choice.id, paperIds: [paperId] }, addedMessage(collections, choice.id, 1));
        },
      }),
    );
    const none: PopupMenuItem[] =
      add.length === 0
        ? [
            {
              id: "none",
              label: "還沒有資料夾，先在左邊新增一個",
              section: "加入資料夾",
              disabled: true,
              onSelect: () => undefined,
            },
          ]
        : [];
    const cite = citationMenuItems((style) => {
      copyCitation(paperId, style, setMessage);
    });
    return [...takeOut, ...add, ...none, ...cite];
  };

  return (
    <div
      className="paper-folder-actions"
      onDragStart={(event) => {
        const paperId = paperIdAt(event.target);
        if (paperId !== undefined) {
          event.dataTransfer.setData(paperDragType, encodeDraggedPapers([paperId]));
          event.dataTransfer.effectAllowed = "copy";
        }
      }}
      onContextMenu={(event) => {
        const paperId = paperIdAt(event.target);
        if (paperId !== undefined) {
          event.preventDefault();
          setMenu({ paperId, x: event.clientX, y: event.clientY });
        }
      }}
    >
      {children}
      {message === null ? null : (
        <p
          className={message.failed ? "paper-folder-message paper-folder-message-failed" : "paper-folder-message"}
          role={message.failed ? "alert" : "status"}
          data-testid="paper-folder-message"
        >
          {message.text}
        </p>
      )}
      {menu === null ? null : (
        <PopupMenu label="論文動作" x={menu.x} y={menu.y} testId="paper-menu" items={items(menu.paperId)} onClose={closeMenu} />
      )}
    </div>
  );
}
