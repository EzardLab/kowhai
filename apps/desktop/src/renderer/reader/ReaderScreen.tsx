import type { TabShortcut } from "@kowhai/reader-bridge";
import { useState } from "react";
import { useMediaQuery } from "../hooks/use-media-query";
import { usePanelAsk } from "../hooks/use-panel-ask";
import type { ReaderTabsControl } from "../hooks/use-reader-tabs";
import { useReadingMode } from "../hooks/use-reading-mode";
import { readerPanelAsks } from "./panel-asks";
import type { PanelView } from "./PanelTabs";
import { PaperPane, readerLayout } from "./PaperPane";
import { closedNarrowChoice, narrowReaderQuery, readerFrame, toggledNarrowChoice } from "./reader-frame";

export interface ReaderScreenProps {
  readonly reader: ReaderTabsControl;
  readonly hidden: boolean;
  readonly authorName: string;
  readonly toolSlot: HTMLElement | null;
  readonly onReadingChange: (reading: boolean) => void;
  readonly onTabShortcut: (shortcut: TabShortcut) => void;
}

export function ReaderScreen({ reader, hidden, authorName, toolSlot, onReadingChange, onTabShortcut }: ReaderScreenProps) {
  const { tabs, active, opening } = reader;
  const [panelOpen, setPanelOpen] = useState(() => readerLayout.current().panelOpen);
  const [panelView, setPanelView] = useState<PanelView>("marks");
  const [readingMode, setReadingMode] = useState(() => readerLayout.current().readingMode);
  const narrow = useMediaQuery(narrowReaderQuery);
  const [narrowChoice, setNarrowChoice] = useState(closedNarrowChoice);
  const [wasNarrow, setWasNarrow] = useState(narrow);
  if (narrow !== wasNarrow) {
    setWasNarrow(narrow);
    setNarrowChoice(closedNarrowChoice);
  }
  const frame = readerFrame({ pdfOpen: active !== undefined, narrow, readingMode, panelOpen, narrowChoice });
  useReadingMode({ reading: frame.reading, onReadingChange, keysActive: !hidden && active !== undefined, platform: window.kowhai.platform, onShortcut: toggleReading });
  usePanelAsk(readerPanelAsks, active?.paperId, (view) => {
    setPanelView(view);
    if (narrow) {
      setNarrowChoice((choice) => ({ ...choice, panel: true }));
    } else if (!panelOpen) {
      setPanelOpen(readerLayout.update({ panelOpen: true }).panelOpen);
    }
  });

  const togglePanel = () => {
    if (narrow) {
      setNarrowChoice((choice) => toggledNarrowChoice(choice, "panel"));
      return;
    }
    setPanelOpen(readerLayout.update({ panelOpen: !panelOpen }).panelOpen);
  };

  function toggleReading() {
    setReadingMode(readerLayout.update({ readingMode: !readerLayout.current().readingMode }).readingMode);
  }

  return (
    <section className="screen reader-screen" hidden={hidden} aria-label="閱讀器" data-testid="reader-screen">
      {tabs.tabs.map((tab) =>
        tab.pdf === null ? null : (
          <PaperPane
            key={`${tab.paperId}-${String(tab.pdf.load)}`}
            pdf={tab.pdf}
            active={tab.paperId === tabs.activeId}
            screenHidden={hidden}
            authorName={authorName}
            narrow={narrow}
            frame={frame}
            toolSlot={toolSlot}
            panelView={panelView}
            onPanelView={setPanelView}
            onTogglePanel={togglePanel}
            onToggleReading={toggleReading}
            onTabShortcut={onTabShortcut}
          />
        ),
      )}
      {active === undefined || active.pdf === null ? (
        <div className="reader-waiting" data-testid="reader-waiting" role="status">
          {opening ? "正在開啟…" : "這篇論文沒有打開。再按一次它的分頁可以重試。"}
        </div>
      ) : null}
    </section>
  );
}
