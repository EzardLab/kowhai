import { closeTabShortcutLabel } from "@kowhai/reader-bridge";
import { Icon } from "../ui";
import type { ReaderTabs } from "./reader-tabs";

const middleButton = 1;
const closeHint = `關閉分頁（${closeTabShortcutLabel(window.kowhai.platform)}）`;

function scrollIntoStrip(tab: HTMLDivElement | null): void {
  tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

interface ReaderTabStripProps {
  readonly tabs: ReaderTabs;
  readonly onReader: boolean;
  readonly onSelect: (paperId: string) => void;
  readonly onClose: (paperId: string) => void;
}

export function ReaderTabStrip({ tabs, onReader, onSelect, onClose }: ReaderTabStripProps) {
  return (
    <div className="reader-tabs" role="tablist" aria-label="開著的論文">
      {tabs.tabs.map((tab) => {
        const chosen = tab.paperId === tabs.activeId;
        const active = onReader && chosen;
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
              title={closeHint}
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
  );
}
