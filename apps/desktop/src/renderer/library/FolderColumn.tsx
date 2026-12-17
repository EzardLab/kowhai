import type { LibraryCollectionRecord } from "../../shared/bridge";
import { NavItem } from "../shell/NavItem";
import { CollectionNav, type ChangeCollection } from "./CollectionNav";
import type { LibraryFolder } from "./library-folder";

export interface FolderColumnProps {
  readonly variant: "column" | "popover";
  readonly collections: readonly LibraryCollectionRecord[];
  readonly paperCount: number;
  readonly unfiledCount: number;
  readonly folder: LibraryFolder;
  readonly onPick: (folder: LibraryFolder) => void;
  readonly onChange?: ChangeCollection;
  readonly onCollapse?: () => void;
  readonly onPin?: () => void;
}

function CollapseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
    </svg>
  );
}

export function FolderColumn({ variant, collections, paperCount, unfiledCount, folder, onPick, onChange, onCollapse, onPin }: FolderColumnProps) {
  const testId = variant === "column" ? "folder-column" : "folder-popover";
  return (
    <section className={`folder-column folder-column-${variant}`} aria-label="資料夾" data-testid={testId}>
      <div className="folder-column-head">
        <h2 className="text-label folder-column-title">資料夾</h2>
        {onPin === undefined ? null : (
          <button type="button" className="folder-column-pin" data-testid="folder-pin" onClick={onPin}>
            固定在左邊
          </button>
        )}
        {onCollapse === undefined ? null : (
          <button type="button" className="folder-column-collapse" aria-label="收起資料夾欄" title="收起資料夾欄" data-testid="folder-collapse" onClick={onCollapse}>
            <CollapseIcon />
          </button>
        )}
      </div>
      <div className="folder-column-body">
        <NavItem
          testId="nav-all-papers"
          active={folder.kind === "all"}
          label="全部論文"
          detail={String(paperCount)}
          onSelect={() => {
            onPick({ kind: "all" });
          }}
        />
        <NavItem
          testId="nav-unfiled"
          active={folder.kind === "unfiled"}
          label="未分類"
          detail={String(unfiledCount)}
          onSelect={() => {
            onPick({ kind: "unfiled" });
          }}
        />
        <CollectionNav
          collections={collections}
          selectedId={folder.kind === "collection" ? folder.id : null}
          onSelect={(id) => {
            onPick({ kind: "collection", id });
          }}
          {...(onChange === undefined ? {} : { onChange })}
        />
      </div>
    </section>
  );
}
