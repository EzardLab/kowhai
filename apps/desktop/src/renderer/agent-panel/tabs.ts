import type { AgentName } from "../../shared/agent-terminal";

export interface TypedText {
  readonly key: number;
  readonly text: string;
}

export interface AgentTab {
  readonly key: number;
  readonly agent: AgentName;
  readonly title: string;
  readonly typed: TypedText | null;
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
  const tab: AgentTab = { key: state.nextKey, agent, title: titleFor(state.tabs, agent), typed: null };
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
    tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, key: state.nextKey, typed: null } : tab)),
    activeKey: state.activeKey === key ? state.nextKey : state.activeKey,
    nextKey: state.nextKey + 1,
  };
}

function claudeTabFor(state: AgentTabs): AgentTab | undefined {
  const active = state.tabs.find((tab) => tab.key === state.activeKey);
  return active?.agent === "claude" ? active : state.tabs.findLast((tab) => tab.agent === "claude");
}

export function typeInClaude(state: AgentTabs, text: string): AgentTabs {
  const withClaude = claudeTabFor(state) === undefined ? addTab(state, "claude") : state;
  const target = claudeTabFor(withClaude);
  if (target === undefined) {
    return withClaude;
  }
  const typed: TypedText = { key: withClaude.nextKey, text };
  return {
    tabs: withClaude.tabs.map((tab) => (tab.key === target.key ? { ...tab, typed } : tab)),
    activeKey: target.key,
    nextKey: withClaude.nextKey + 1,
  };
}
