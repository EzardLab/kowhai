import { readerPanelAsks, type PanelAsk } from "../reader/panel-asks";
import type { PendingStore } from "../reader/pending-store";
import { readerJumps, type JumpStore } from "../reader/reader-jump";
import { readerOpens, type PaperOpenRequest } from "../reader/reader-open";
import type { SearchTarget } from "./search-view";

export interface ReaderStores {
  readonly opens: PendingStore<PaperOpenRequest>;
  readonly jumps: JumpStore;
  readonly panels: PendingStore<PanelAsk>;
}

export const readerStores: ReaderStores = { opens: readerOpens, jumps: readerJumps, panels: readerPanelAsks };

export function goToTarget(target: SearchTarget, stores: ReaderStores, showReader: () => void): void {
  showReader();
  switch (target.kind) {
    case "open":
      stores.opens.request({ paperId: target.paperId });
      return;
    case "note":
      stores.opens.request({ paperId: target.paperId });
      stores.panels.request({ paperId: target.paperId, view: "note" });
      return;
    case "jump":
      stores.jumps.request(target.jump);
  }
}
