import { useState } from "react";
import { agentNames } from "../../shared/agent-terminal";
import { useAgentAsk } from "../hooks/use-agent-ask";
import { PanelHandle } from "../shell/PanelHandle";
import { Button } from "../ui/Button";
import { AgentTerminal } from "./AgentTerminal";
import { askPrompt } from "./ask-prompt";
import { addTab, agentLabels, closeTab, noTabs, restartTab, typeInClaude } from "./tabs";

export function AgentPanel({ hidden, onHide }: { readonly hidden: boolean; readonly onHide: () => void }) {
  const [state, setState] = useState(noTabs);
  useAgentAsk((ask) => {
    setState((now) => typeInClaude(now, askPrompt(ask)));
  });
  const newButtons = agentNames.map((agent) => (
    <Button
      key={agent}
      size="sm"
      data-testid={`agent-new-${agent}`}
      aria-label={`新的 ${agentLabels[agent]} 對話`}
      onClick={() => {
        setState((now) => addTab(now, agent));
      }}
    >
      ＋ {agentLabels[agent]}
    </Button>
  ));
  const empty = state.tabs.length === 0;

  return (
    <aside className="agent-panel" aria-label="AI 對話" data-testid="agent-panel" hidden={hidden}>
      <PanelHandle panel="agent" />
      <header className="agent-panel-head">
        <h2 className="text-heading">AI 對話</h2>
        <div className="agent-panel-actions">
          {empty ? null : newButtons}
          <Button size="sm" variant="quiet" data-testid="agent-panel-hide" onClick={onHide}>
            收起
          </Button>
        </div>
      </header>
      {empty ? (
        <div className="agent-panel-empty" data-testid="agent-panel-empty">
          <p>選一個 agent 開始對話。它用你自己的帳號執行，收起面板時對話會繼續。</p>
          <div className="agent-panel-actions">{newButtons}</div>
        </div>
      ) : (
        <div className="agent-tabs" role="tablist" aria-label="對話">
          {state.tabs.map((tab) => (
            <div key={tab.key} className="agent-tab" data-active={tab.key === state.activeKey}>
              <button
                type="button"
                role="tab"
                className="agent-tab-name"
                aria-selected={tab.key === state.activeKey}
                data-testid="agent-tab"
                onClick={() => {
                  setState((now) => ({ ...now, activeKey: tab.key }));
                }}
              >
                {tab.title}
              </button>
              <button
                type="button"
                className="agent-tab-close"
                aria-label={`結束 ${tab.title}`}
                data-testid="agent-tab-close"
                onClick={() => {
                  setState((now) => closeTab(now, tab.key));
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {state.tabs.map((tab) => (
        <AgentTerminal
          key={tab.key}
          agent={tab.agent}
          title={tab.title}
          active={tab.key === state.activeKey}
          shown={!hidden && tab.key === state.activeKey}
          typed={tab.typed}
          onRestart={() => {
            setState((now) => restartTab(now, tab.key));
          }}
        />
      ))}
    </aside>
  );
}
