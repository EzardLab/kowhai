import { useRef, useState, type ChangeEvent } from "react";
import { useMediaQuery } from "../hooks/use-media-query";
import { usePaperRequests } from "../hooks/use-paper-requests";
import { useReaderJump } from "../hooks/use-reader-jump";
import { useReadingMode } from "../hooks/use-reading-mode";
import type { LibraryPaper } from "../library/papers";
import { EmptyState } from "../shell/EmptyState";
import { Button } from "../ui";
import { PaperPane, readerLayout } from "./PaperPane";
import { closedNarrowChoice, narrowReaderQuery, readerFrame, toggledNarrowChoice } from "./reader-frame";
import { jumpFits, pageLabel, readerJumps, type ReaderJump } from "./reader-jump";
import { readerOpens, storedPaperNotice } from "./reader-open";
import { sha256Hex } from "./reader-store";
import { activeTab, closeTab, newTab, noReaderTabs, openTab, selectTab, type ReaderTabs } from "./reader-tabs";
import { ReaderShelf } from "./ReaderShelf";
import { ReaderTabStrip } from "./ReaderTabStrip";

export interface ReaderScreenProps {
  readonly hidden: boolean;
  readonly authorName: string;
  readonly papersToReopen: readonly LibraryPaper[];
  readonly onActivePaper: (paper: { readonly name: string; readonly paperId: string } | null) => void;
  readonly onReadingChange: (reading: boolean) => void;
}

const pickerId = "open-pdf";

function PdfPicker({ label, primary }: { readonly label: string; readonly primary: boolean }) {
  return (
    <label htmlFor={pickerId} className={`k-button k-button-${primary ? "primary" : "secondary"} k-button-sm reader-pick`}>
      {label}
    </label>
  );
}

interface JumpBarProps {
  readonly jump: ReaderJump;
  readonly otherPaperOpen: boolean;
}

function JumpBar({ jump, otherPaperOpen }: JumpBarProps) {
  return (
    <div className="reader-jump" data-testid="reader-jump" role="status">
      <span className="reader-jump-text">
        要跳到「{jump.paperTitle}」{pageLabel(jump.page)}，請開啟這篇論文的 PDF。
        {otherPaperOpen ? "現在開著的是另一篇論文。" : ""}
      </span>
      <PdfPicker label="開啟這篇的 PDF" primary />
      <Button
        variant="quiet"
        size="sm"
        data-testid="reader-jump-cancel"
        onClick={() => {
          readerJumps.drop();
        }}
      >
        取消
      </Button>
    </div>
  );
}

export function ReaderScreen({ hidden, authorName, papersToReopen, onActivePaper, onReadingChange }: ReaderScreenProps) {
  const [tabs, setTabs] = useState<ReaderTabs>(noReaderTabs);
  const latestTabs = useRef<ReaderTabs>(noReaderTabs);
  const latestOpening = useRef(0);
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(() => readerLayout.current().panelOpen);
  const [readingMode, setReadingMode] = useState(() => readerLayout.current().readingMode);
  const narrow = useMediaQuery(narrowReaderQuery);
  const [narrowChoice, setNarrowChoice] = useState(closedNarrowChoice);
  const [wasNarrow, setWasNarrow] = useState(narrow);
  if (narrow !== wasNarrow) {
    setWasNarrow(narrow);
    setNarrowChoice(closedNarrowChoice);
  }
  const active = activeTab(tabs);
  const shownPaperId = active === undefined || active.pdf === null ? undefined : active.paperId;
  const frame = readerFrame({ pdfOpen: active !== undefined, narrow, readingMode, panelOpen, narrowChoice });
  useReadingMode({ reading: frame.reading, onReadingChange, keysActive: !hidden && active !== undefined, platform: window.kowhai.platform, onShortcut: toggleReading });

  function startOpening(open: (isLatest: () => boolean) => Promise<void>) {
    latestOpening.current += 1;
    const opening = latestOpening.current;
    const isLatest = () => latestOpening.current === opening;
    open(isLatest).catch((reason: unknown) => {
      if (isLatest()) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    });
  }

  function keepTabs(next: ReaderTabs) {
    latestTabs.current = next;
    setTabs(next);
  }

  function showTabs(next: ReaderTabs) {
    latestOpening.current += 1;
    setError(null);
    setNotice(null);
    keepTabs(next);
    const shown = activeTab(next);
    onActivePaper(shown === undefined ? null : { name: shown.name, paperId: shown.paperId });
    if (shown?.pdf === null) {
      openStored(shown.paperId);
    }
  }

  function openStored(paperId: string) {
    startOpening(async (isLatest) => {
      const result = await window.kowhai.reader.openStoredPaper(paperId);
      if (!isLatest()) {
        return;
      }
      if (result.kind === "opened") {
        showTabs(openTab(latestTabs.current, { name: result.fileName, bytes: result.content, paper: result.paper }));
      } else {
        setError(null);
        setNotice(storedPaperNotice(result));
      }
    });
  }

  function openPaper(paperId: string) {
    if (latestTabs.current.tabs.some((tab) => tab.paperId === paperId)) {
      showTabs(selectTab(latestTabs.current, paperId));
    } else {
      openStored(paperId);
    }
  }

  const choosePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }
    startOpening(async (isLatest) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const paper = await window.kowhai.reader.openPaper({ sha256: await sha256Hex(bytes), fileName: file.name, content: bytes });
      if (isLatest()) {
        showTabs(openTab(latestTabs.current, { name: file.name, bytes, paper }));
      }
    });
  };

  const close = (paperId: string) => {
    const before = latestTabs.current;
    const next = closeTab(before, paperId);
    if (next.activeId === before.activeId) {
      keepTabs(next);
    } else {
      showTabs(next);
    }
  };

  usePaperRequests(readerOpens, readerJumps, shownPaperId, openPaper);
  const jump = useReaderJump(readerJumps, () => false);
  const askedJump = jump === null || jumpFits(jump, shownPaperId) ? null : jump;
  const pickerShown = active === undefined || askedJump !== null;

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
      <div className="reader-bar">
        {tabs.tabs.length === 0 ? null : (
          <ReaderTabStrip
            tabs={tabs}
            onSelect={(paperId) => {
              showTabs(selectTab(latestTabs.current, paperId));
            }}
            onClose={close}
            onNew={() => {
              showTabs(newTab(latestTabs.current));
            }}
          />
        )}
        <input
          id={pickerId}
          className="visually-hidden"
          data-testid="open-pdf"
          type="file"
          accept="application/pdf,.pdf"
          tabIndex={pickerShown ? 0 : -1}
          onChange={choosePdf}
        />
        {pickerShown ? <PdfPicker label="開啟 PDF" primary={false} /> : null}
        {tabs.tabs.length === 0 ? <span className="reader-bar-hint">還沒有開啟論文</span> : null}
        <div className="reader-bar-tools" ref={setToolSlot} />
      </div>
      {notice === null && error === null ? null : (
        <div className="reader-messages">
          {notice === null ? null : (
            <span className="reader-notice" data-testid="reader-notice" role="status">
              {notice}
            </span>
          )}
          {error === null ? null : (
            <span className="reader-error" data-testid="reader-error" role="alert">
              {error}
            </span>
          )}
        </div>
      )}
      {askedJump === null ? null : <JumpBar jump={askedJump} otherPaperOpen={shownPaperId !== undefined} />}
      <div className="reader-panes">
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
              onTogglePanel={togglePanel}
              onToggleReading={toggleReading}
            />
          ),
        )}
        {active?.pdf === null ? (
          <div className="reader-waiting" data-testid="reader-waiting" role="status">
            {notice === null && error === null ? "正在開啟…" : "這篇論文沒有打開。再按一次它的分頁可以重試。"}
          </div>
        ) : null}
        {active === undefined ? (
          <div className="reader-empty">
            <EmptyState title="選一個 PDF 開始讀" testId="reader-empty" actions={<PdfPicker label="選擇 PDF" primary />}>
              PDF 會在 zotero/reader 裡打開。你畫的螢光標記和底線會列在右邊。
            </EmptyState>
            <ReaderShelf papers={papersToReopen} onOpen={openPaper} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
