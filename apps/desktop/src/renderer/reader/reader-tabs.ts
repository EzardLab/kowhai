import type { ReaderPaper } from "../../shared/reader";

export const loadedLimit = 3;

export interface OpenedPaper {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly paper: ReaderPaper;
}

export interface LoadedPdf {
  readonly bytes: Uint8Array;
  readonly paper: ReaderPaper;
  readonly load: number;
}

export interface ReaderTab {
  readonly paperId: string;
  readonly name: string;
  readonly usedAt: number;
  readonly pdf: LoadedPdf | null;
}

export interface ReaderTabs {
  readonly tabs: readonly ReaderTab[];
  readonly activeId: string | null;
  readonly uses: number;
}

export const noReaderTabs: ReaderTabs = { tabs: [], activeId: null, uses: 0 };

export function activeTab(state: ReaderTabs): ReaderTab | undefined {
  return state.tabs.find((tab) => tab.paperId === state.activeId);
}

function unloadLeastUsed(tabs: readonly ReaderTab[]): readonly ReaderTab[] {
  const loaded = tabs.filter((tab) => tab.pdf !== null).sort((one, other) => other.usedAt - one.usedAt);
  const kept = new Set(loaded.slice(0, loadedLimit).map((tab) => tab.paperId));
  return tabs.map((tab) => (tab.pdf === null || kept.has(tab.paperId) ? tab : { ...tab, pdf: null }));
}

export function selectTab(state: ReaderTabs, paperId: string): ReaderTabs {
  if (!state.tabs.some((tab) => tab.paperId === paperId)) {
    return state;
  }
  const uses = state.uses + 1;
  return { tabs: state.tabs.map((tab) => (tab.paperId === paperId ? { ...tab, usedAt: uses } : tab)), activeId: paperId, uses };
}

export function openTab(state: ReaderTabs, opened: OpenedPaper): ReaderTabs {
  const { paperId } = opened.paper;
  const pdf: LoadedPdf = { bytes: opened.bytes, paper: opened.paper, load: state.uses + 1 };
  const known = state.tabs.some((tab) => tab.paperId === paperId);
  const tabs = known
    ? state.tabs.map((tab) => (tab.paperId === paperId ? { ...tab, pdf } : tab))
    : [...state.tabs, { paperId, name: opened.name, usedAt: 0, pdf }];
  const selected = selectTab({ ...state, tabs }, paperId);
  return { ...selected, tabs: unloadLeastUsed(selected.tabs) };
}

export function unloadAllBut(state: ReaderTabs, paperId: string | null): ReaderTabs {
  return { ...state, tabs: state.tabs.map((tab) => (tab.paperId === paperId || tab.pdf === null ? tab : { ...tab, pdf: null })) };
}

export function closeTab(state: ReaderTabs, paperId: string): ReaderTabs {
  const index = state.tabs.findIndex((tab) => tab.paperId === paperId);
  if (index === -1) {
    return state;
  }
  const tabs = state.tabs.filter((tab) => tab.paperId !== paperId);
  if (state.activeId !== paperId) {
    return { ...state, tabs };
  }
  const neighbour = tabs[Math.min(index, tabs.length - 1)];
  const closed: ReaderTabs = { ...state, tabs, activeId: null };
  return neighbour === undefined ? closed : selectTab(closed, neighbour.paperId);
}

export function tabBeside(state: ReaderTabs, shownId: string | null, by: 1 | -1): string | null {
  const order = [null, ...state.tabs.map((tab) => tab.paperId)];
  return order.at((order.indexOf(shownId) + by) % order.length) ?? null;
}

export const tabsKey = "kowhai.reader.tabs";

export function formatTabs(state: ReaderTabs): string {
  return new URLSearchParams(state.tabs.flatMap((tab) => [["paper", tab.paperId], ["name", tab.name]])).toString();
}

export function parseTabs(text: string | null): ReaderTabs {
  const fields = new URLSearchParams(text ?? "");
  const names = fields.getAll("name");
  const tabs = new Map<string, ReaderTab>();
  for (const [index, paperId] of fields.getAll("paper").entries()) {
    const name = names[index];
    if (paperId !== "" && name !== undefined) {
      tabs.set(paperId, { paperId, name, usedAt: 0, pdf: null });
    }
  }
  return { ...noReaderTabs, tabs: [...tabs.values()] };
}
