import { useEffect, useSyncExternalStore } from "react";
import { agentAsks, type AgentAsk } from "../agent-panel/ask-prompt";

export function useAgentAskWaiting(): boolean {
  return useSyncExternalStore(agentAsks.subscribe, agentAsks.pending) !== null;
}

export function useAgentAsk(take: (ask: AgentAsk) => void): void {
  const ask = useSyncExternalStore(agentAsks.subscribe, agentAsks.pending);
  useEffect(() => {
    if (ask !== null) {
      agentAsks.settle(ask);
      take(ask);
    }
  });
}
