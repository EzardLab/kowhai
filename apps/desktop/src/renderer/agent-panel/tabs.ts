import type { AgentName } from "../../shared/agent-terminal";

export interface AgentTab {
  readonly key: number;
  readonly agent: AgentName;
  readonly title: string;
}

export interface AgentTabs {
  readonly tabs: readonly AgentTab[];
  readonly activeKey: number | null;
  readonly nextKey: number;
}

export const noTabs: AgentTabs = { tabs: [], activeKey: null, nextKey: 1 };

export const agentLabels: Readonly<Record<AgentName, string>> = { claude: "Claude", codex: "Codex" };

function titleFor(tabs: readonly AgentTab[], agent: AgentName): string {
  const label = agentLabels[agent];
  const taken = new Set(tabs.map((tab) => tab.title));
  let number = 1;
  let title = label;
  while (taken.has(title)) {
    number += 1;
    title = `${label} ${number}`;
  }
  return title;
}

export function addTab(state: AgentTabs, agent: AgentName): AgentTabs {
  const tab: AgentTab = { key: state.nextKey, agent, title: titleFor(state.tabs, agent) };
  return { tabs: [...state.tabs, tab], activeKey: tab.key, nextKey: state.nextKey + 1 };
}

export function closeTab(state: AgentTabs, key: number): AgentTabs {
  const index = state.tabs.findIndex((tab) => tab.key === key);
  if (index === -1) {
    return state;
  }
  const tabs = state.tabs.filter((tab) => tab.key !== key);
  const neighbour = tabs[Math.min(index, tabs.length - 1)];
  return { ...state, tabs, activeKey: state.activeKey === key ? (neighbour?.key ?? null) : state.activeKey };
}

export function restartTab(state: AgentTabs, key: number): AgentTabs {
  return {
    tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, key: state.nextKey } : tab)),
    activeKey: state.activeKey === key ? state.nextKey : state.activeKey,
    nextKey: state.nextKey + 1,
  };
}
