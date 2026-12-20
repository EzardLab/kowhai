import type { AgentName } from "../../shared/agent-terminal";
import { useAgentTerminal } from "../hooks/use-agent-terminal";
import { Button } from "../ui/Button";
import type { TypedText } from "./tabs";

export interface AgentTerminalProps {
  readonly agent: AgentName;
  readonly title: string;
  readonly active: boolean;
  readonly shown: boolean;
  readonly typed: TypedText | null;
  readonly onRestart: () => void;
}

export function AgentTerminal({ agent, title, active, shown, typed, onRestart }: AgentTerminalProps) {
  const { hostRef, state } = useAgentTerminal(agent, shown, typed);
  return (
    <section className="agent-terminal" role="tabpanel" aria-label={title} hidden={!active} data-testid="agent-terminal" data-state={state.kind}>
      <div className="agent-terminal-screen" ref={hostRef} data-testid="agent-terminal-screen" />
      {state.kind === "ended" || state.kind === "failed" ? (
        <div className="agent-terminal-over" role="status" data-testid="agent-terminal-over">
          <span>{state.kind === "failed" ? state.message : `對話已結束（代碼 ${state.exitCode}）。`}</span>
          <Button size="sm" data-testid="agent-terminal-restart" onClick={onRestart}>
            重新開始
          </Button>
        </div>
      ) : null}
    </section>
  );
}
