import { describe, expect, it } from "vitest";
import { emptyUndoState, isUndoState, menuLabel, newsAction, newsMessage } from "./undo";

describe("undo state from main", () => {
  it("accepts an empty state and one with steps and news", () => {
    expect(isUndoState(emptyUndoState)).toBe(true);
    expect(isUndoState({ undo: "刪除註記", redo: "確認論點", news: { serial: 3, kind: "undone", label: "確認論點", parts: ["claims"] } })).toBe(true);
  });

  it("refuses anything else", () => {
    for (const value of [
      null,
      "state",
      { undo: "", redo: null, news: null },
      { undo: null, redo: 3, news: null },
      { undo: null, redo: null },
      { undo: null, redo: null, news: { serial: 0, kind: "done", label: "x", parts: [] } },
      { undo: null, redo: null, news: { serial: 1.5, kind: "done", label: "x", parts: [] } },
      { undo: null, redo: null, news: { serial: 1, kind: "wiped", label: "x", parts: [] } },
      { undo: null, redo: null, news: { serial: 1, kind: "done", label: "", parts: [] } },
      { undo: null, redo: null, news: { serial: 1, kind: "done", label: "x" } },
      { undo: null, redo: null, news: { serial: 1, kind: "done", label: "x", parts: [3] } },
      { undo: "x".repeat(201), redo: null, news: null },
    ]) {
      expect(isUndoState(value)).toBe(false);
    }
  });
});

describe("what the toast and the menu say", () => {
  it("says what was done, undone or redone, and offers the way back", () => {
    expect(newsMessage({ serial: 1, kind: "done", label: "刪除註記", parts: [] })).toBe("已刪除註記");
    expect(newsAction({ serial: 1, kind: "done", label: "刪除註記", parts: [] })).toBe("undo");
    expect(newsMessage({ serial: 2, kind: "undone", label: "刪除註記", parts: [] })).toBe("已復原：刪除註記");
    expect(newsAction({ serial: 2, kind: "undone", label: "刪除註記", parts: [] })).toBe("redo");
    expect(newsMessage({ serial: 3, kind: "redone", label: "刪除註記", parts: [] })).toBe("已重做：刪除註記");
    expect(newsAction({ serial: 3, kind: "redone", label: "刪除註記", parts: [] })).toBe("undo");
  });

  it("names the step in the menu, or just the verb when there is none", () => {
    expect(menuLabel("undo", "匯入 12 篇論文")).toBe("復原「匯入 12 篇論文」");
    expect(menuLabel("redo", null)).toBe("重做");
  });
});
