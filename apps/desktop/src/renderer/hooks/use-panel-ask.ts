import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { panelAskFits, type PanelAsk } from "../reader/panel-asks";
import type { PanelView } from "../reader/PanelTabs";
import type { PendingStore } from "../reader/pending-store";

export function usePanelAsk(store: PendingStore<PanelAsk>, shownPaperId: string | undefined, show: (view: PanelView) => void): void {
  const ask = useSyncExternalStore(store.subscribe, store.pending);
  const showView = useEffectEvent(show);

  useEffect(() => {
    if (panelAskFits(ask, shownPaperId)) {
      store.settle(ask);
      showView(ask.view);
    }
  }, [ask, shownPaperId, store]);
}
