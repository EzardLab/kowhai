import type { PanelView } from "./PanelTabs";
import { createPendingStore, type PendingStore } from "./pending-store";

export interface PanelAsk {
  readonly paperId: string;
  readonly view: PanelView;
}

export const readerPanelAsks: PendingStore<PanelAsk> = createPendingStore<PanelAsk>();

export function panelAskFits(ask: PanelAsk | null, paperId: string | undefined): ask is PanelAsk {
  return ask !== null && paperId !== undefined && ask.paperId === paperId;
}
