import { describe, expect, it } from "vitest";
import { emptyUndoState, goneMessage, isUndoRun, isUndoState, menuLabel, newsAction, newsMessage, parseStepId, type UndoNews } from "./undo";

const steps = { undoStep: null, redoStep: null };

function news(kind: UndoNews["kind"], label: string, skipped: readonly string[] = []): UndoNews {
  return { serial: 1, kind, label, parts: [], step: 4, skipped };
}

describe("undo state from main", () => {
  it("accepts an empty state and one with steps and news", () => {
    expect(isUndoState(emptyUndoState)).toBe(true);
    expect(
      isUndoState({ undo: "刪除註記", redo: "確認論點", undoStep: 2, redoStep: 3, news: { serial: 3, kind: "undone", label: "確認論點", parts: ["claims"], step: 3, skipped: [] } }),
    ).toBe(true);
    expect(isUndoState({ ...steps, undo: null, redo: null, news: { serial: 3, kind: "skipped", label: "加入找到的論文", parts: [], step: 0, skipped: ["加入找到的論文"] } })).toBe(true);
  });

  it("refuses anything else", () => {
    const good = { serial: 1, kind: "done", label: "x", parts: [], step: 1, skipped: [] };
    for (const value of [
      null,
      "state",
      { ...steps, undo: "", redo: null, news: null },
      { ...steps, undo: null, redo: 3, news: null },
      { ...steps, undo: null, redo: null },
      { undo: null, redo: null, news: null },
      { ...steps, undoStep: 0, undo: null, redo: null, news: null },
      { ...steps, redoStep: 1.5, undo: null, redo: null, news: null },
      { ...steps, undo: null, redo: null, news: { ...good, serial: 0 } },
      { ...steps, undo: null, redo: null, news: { ...good, serial: 1.5 } },
      { ...steps, undo: null, redo: null, news: { ...good, kind: "wiped" } },
      { ...steps, undo: null, redo: null, news: { ...good, label: "" } },
      { ...steps, undo: null, redo: null, news: { ...good, parts: undefined } },
      { ...steps, undo: null, redo: null, news: { ...good, parts: [3] } },
      { ...steps, undo: null, redo: null, news: { ...good, step: -1 } },
      { ...steps, undo: null, redo: null, news: { ...good, skipped: [""] } },
      { ...steps, undo: "x".repeat(201), redo: null, news: null },
    ]) {
      expect(isUndoState(value)).toBe(false);
    }
  });

  it("tells whether a run did anything", () => {
    expect(isUndoRun({ ...emptyUndoState, ran: false })).toBe(true);
    expect(isUndoRun(emptyUndoState)).toBe(false);
  });

  it("reads the step a toast asks for", () => {
    expect(parseStepId(undefined)).toBeUndefined();
    expect(parseStepId(7)).toBe(7);
    for (const value of [0, -1, 1.5, "7", null]) {
      expect(parseStepId(value)).toBeNull();
    }
  });
});

describe("what the toast and the menu say", () => {
  it("says what was done, undone or redone, and offers the way back", () => {
    expect(newsMessage(news("done", "刪除註記"))).toBe("已刪除註記");
    expect(newsAction(news("done", "刪除註記"))).toBe("undo");
    expect(newsMessage(news("undone", "刪除註記"))).toBe("已復原：刪除註記");
    expect(newsAction(news("undone", "刪除註記"))).toBe("redo");
    expect(newsMessage(news("redone", "刪除註記"))).toBe("已重做：刪除註記");
    expect(newsAction(news("redone", "刪除註記"))).toBe("undo");
  });

  it("says which steps were skipped because their paper got more since", () => {
    expect(newsMessage(news("undone", "新增資料夾", ["加入找到的論文"]))).toBe("已復原：新增資料夾（略過「加入找到的論文」：這篇論文之後加了內容）");
    expect(newsMessage(news("skipped", "加入找到的論文", ["加入找到的論文"]))).toBe("「加入找到的論文」無法復原：這篇論文之後加了內容");
    expect(newsAction(news("skipped", "加入找到的論文", ["加入找到的論文"]))).toBeUndefined();
  });

  it("says when the toast's own step can no longer be undone", () => {
    expect(goneMessage("undo", "匯入 3 篇論文")).toBe("「匯入 3 篇論文」已無法復原");
    expect(goneMessage("redo", "刪除註記")).toBe("「刪除註記」已無法重做");
  });

  it("names the step in the menu, or just the verb when there is none", () => {
    expect(menuLabel("undo", "匯入 12 篇論文")).toBe("復原「匯入 12 篇論文」");
    expect(menuLabel("redo", null)).toBe("重做");
  });
});
