import { useRef, useState } from "react";
import { jumpFits, readerJumps, type ReaderJump } from "../reader/reader-jump";
import { readerOpens, storedPaperNotice } from "../reader/reader-open";
import { sha256Hex } from "../reader/reader-store";
import { activeTab, closeTab, formatTabs, openTab, parseTabs, selectTab, tabsKey, unloadAllBut, type ReaderTab, type ReaderTabs } from "../reader/reader-tabs";
import { usePaperRequests } from "./use-paper-requests";
import { useReaderJump } from "./use-reader-jump";

interface ReaderTabsOptions {
  readonly onShowReader: () => void;
  readonly onNotOpened: () => void;
  readonly onActivePaper: (paperId: string | null) => void;
}

export interface ReaderTabsControl {
  readonly tabs: ReaderTabs;
  readonly active: ReaderTab | undefined;
  readonly opening: boolean;
  readonly notice: string | null;
  readonly error: string | null;
  readonly askedJump: ReaderJump | null;
  readonly openFile: (file: File) => void;
  readonly select: (paperId: string) => void;
  readonly close: (paperId: string, onScreen: boolean) => void;
  readonly dismiss: () => void;
  readonly reload: () => void;
}

function savedTabs(): ReaderTabs {
  return parseTabs(window.localStorage.getItem(tabsKey));
}

function saveTabs(tabs: ReaderTabs): void {
  try {
    window.localStorage.setItem(tabsKey, formatTabs(tabs));
  } catch {
    return;
  }
}

export function useReaderTabs({ onShowReader, onNotOpened, onActivePaper }: ReaderTabsOptions): ReaderTabsControl {
  const [tabs, setTabs] = useState(savedTabs);
  const latestTabs = useRef(tabs);
  const latestOpening = useRef(0);
  const [opening, setOpening] = useState(() => readerOpens.pending() !== null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function dismiss() {
    setNotice(null);
    setError(null);
  }

  function startOpening(open: (isLatest: () => boolean) => Promise<void>) {
    latestOpening.current += 1;
    const current = latestOpening.current;
    const isLatest = () => latestOpening.current === current;
    dismiss();
    setOpening(true);
    open(isLatest)
      .catch((reason: unknown) => {
        if (isLatest()) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (isLatest()) {
          setOpening(false);
        }
      });
  }

  function keepTabs(next: ReaderTabs) {
    latestTabs.current = next;
    setTabs(next);
    saveTabs(next);
    onActivePaper(next.activeId);
  }

  function openStored(paperId: string) {
    startOpening(async (isLatest) => {
      const result = await window.kowhai.reader.openStoredPaper(paperId);
      if (!isLatest()) {
        return;
      }
      if (result.kind === "opened") {
        keepTabs(openTab(latestTabs.current, { name: result.fileName, bytes: result.content, paper: result.paper }));
      } else {
        setNotice(storedPaperNotice(result));
        if (!latestTabs.current.tabs.some((tab) => tab.paperId === paperId)) {
          onNotOpened();
        }
      }
    });
  }

  function showTab(next: ReaderTabs) {
    latestOpening.current += 1;
    setOpening(false);
    dismiss();
    keepTabs(next);
    const shown = activeTab(next);
    if (shown?.pdf === null) {
      openStored(shown.paperId);
    }
  }

  function openPaper(paperId: string) {
    if (latestTabs.current.tabs.some((tab) => tab.paperId === paperId)) {
      showTab(selectTab(latestTabs.current, paperId));
    } else {
      openStored(paperId);
    }
  }

  const active = activeTab(tabs);
  const shownPaperId = active === undefined || active.pdf === null ? undefined : active.paperId;
  usePaperRequests(readerOpens, readerJumps, shownPaperId, openPaper);
  const jump = useReaderJump(readerJumps, () => false);

  return {
    tabs,
    active,
    opening,
    notice,
    error,
    askedJump: jump === null || opening || jumpFits(jump, shownPaperId) ? null : jump,
    openFile: (file) => {
      onShowReader();
      startOpening(async (isLatest) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const paper = await window.kowhai.reader.openPaper({ sha256: await sha256Hex(bytes), fileName: file.name, content: bytes });
        if (isLatest()) {
          keepTabs(openTab(latestTabs.current, { name: file.name, bytes, paper }));
        }
      });
    },
    select: (paperId) => {
      onShowReader();
      showTab(selectTab(latestTabs.current, paperId));
    },
    close: (paperId, onScreen) => {
      const before = latestTabs.current;
      const next = closeTab(before, paperId);
      if (onScreen && next.activeId !== before.activeId) {
        showTab(next);
      } else {
        keepTabs(next);
      }
    },
    dismiss,
    reload: () => {
      const shown = activeTab(latestTabs.current);
      keepTabs(unloadAllBut(latestTabs.current, shown?.paperId ?? null));
      if (shown?.pdf !== null && shown?.pdf !== undefined) {
        openStored(shown.paperId);
      }
    },
  };
}
