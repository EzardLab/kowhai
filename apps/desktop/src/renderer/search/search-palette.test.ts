import { describe, expect, it } from "vitest";
import { createPendingStore } from "../reader/pending-store";
import { panelAskFits, type PanelAsk } from "../reader/panel-asks";
import { createJumpStore } from "../reader/reader-jump";
import type { PaperOpenRequest } from "../reader/reader-open";
import { goToTarget } from "./search-go";
import { createPaletteStore } from "./search-palette";

describe("createPaletteStore", () => {
  it("opens, closes and toggles, and tells listeners only when it changes", () => {
    const store = createPaletteStore();
    let calls = 0;
    const stop = store.subscribe(() => {
      calls += 1;
    });
    store.open();
    store.open();
    expect([store.isOpen(), calls]).toEqual([true, 1]);
    store.toggle();
    expect([store.isOpen(), calls]).toEqual([false, 2]);
    store.close();
    stop();
    store.toggle();
    expect([store.isOpen(), calls]).toEqual([true, 2]);
  });
});

function stores() {
  return { opens: createPendingStore<PaperOpenRequest>(), jumps: createJumpStore(), panels: createPendingStore<PanelAsk>() };
}

describe("goToTarget", () => {
  it("shows the reader and asks it to open the paper", () => {
    const asked = stores();
    let shown = 0;
    goToTarget({ kind: "open", paperId: "p1" }, asked, () => {
      shown += 1;
    });
    expect([shown, asked.opens.pending(), asked.jumps.pending(), asked.panels.pending()]).toEqual([1, { paperId: "p1" }, null, null]);
  });

  it("opens the paper with its note side showing", () => {
    const asked = stores();
    goToTarget({ kind: "note", paperId: "p2" }, asked, () => undefined);
    expect([asked.opens.pending(), asked.panels.pending()]).toEqual([{ paperId: "p2" }, { paperId: "p2", view: "note" }]);
  });

  it("asks the reader to jump to a place, which opens the paper when another one is showing", () => {
    const asked = stores();
    const jump = { paperId: "p1", paperTitle: "Twin", annotationId: "a1", page: 3 };
    goToTarget({ kind: "jump", jump }, asked, () => undefined);
    expect([asked.opens.pending(), asked.jumps.pending()]).toEqual([null, jump]);
  });
});

describe("panelAskFits", () => {
  it("fits only the paper it was asked for", () => {
    const ask = { paperId: "p1", view: "note" } as const;
    expect(panelAskFits(ask, "p1")).toBe(true);
    expect(panelAskFits(ask, "p2")).toBe(false);
    expect(panelAskFits(ask, undefined)).toBe(false);
    expect(panelAskFits(null, "p1")).toBe(false);
  });
});
