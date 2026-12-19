import { Icon, IconButton } from "../ui";
import type { ReaderTabs } from "./reader-tabs";

const middleButton = 1;

function scrollIntoStrip(tab: HTMLDivElement | null): void {
  tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

interface ReaderTabStripProps {
  readonly tabs: ReaderTabs;
  readonly onSelect: (paperId: string) => void;
  readonly onClose: (paperId: string) => void;
  readonly onNew: () => void;
}

export function ReaderTabStrip({ tabs, onSelect, onClose, onNew }: ReaderTabStripProps) {
  return (
    <div className="reader-tab-strip">
      <div className="reader-tabs" role="tablist" aria-label="開著的論文">
        {tabs.tabs.map((tab) => {
          const active = tab.paperId === tabs.activeId;
          return (
            <div
              key={tab.paperId}
              ref={active ? scrollIntoStrip : null}
              className="reader-tab"
              data-testid="reader-tab"
              data-active={String(active)}
              data-loaded={String(tab.pdf !== null)}
              title={tab.name}
              onAuxClick={(event) => {
                if (event.button === middleButton) {
                  onClose(tab.paperId);
                }
              }}
            >
              <button
                type="button"
                role="tab"
                className="reader-tab-name"
                aria-selected={active}
                onClick={() => {
                  onSelect(tab.paperId);
                }}
              >
                <span {...(active ? { "data-testid": "open-pdf-name" } : {})}>{tab.name}</span>
              </button>
              <button
                type="button"
                className="reader-tab-close"
                data-testid="reader-tab-close"
                aria-label={`關閉 ${tab.name}`}
                onClick={() => {
                  onClose(tab.paperId);
                }}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <IconButton icon="plus" label="開新分頁" aria-pressed={tabs.activeId === null} data-testid="reader-tab-new" onClick={onNew} />
    </div>
  );
}
