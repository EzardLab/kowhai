import { describe, expect, it } from "vitest";
import { emptyUndoState, type UndoNews, type UndoRun } from "../../shared/undo";
import type { ToastRequest } from "./toast";
import { freshNews, marksChangedBy, runOwnStep, undoToast } from "./undo-toast";

function news(serial: number, kind: UndoNews["kind"], label: string, parts: readonly string[] = [], skipped: readonly string[] = []): UndoNews {
  return { serial, kind, label, parts, step: 3, skipped };
}

function bridge(ran: boolean): { readonly asked: string[]; readonly undo: (step?: number) => Promise<UndoRun>; readonly redo: (step?: number) => Promise<UndoRun> } {
  const asked: string[] = [];
  const answer = (verb: string) => (step?: number) => {
    asked.push(`${verb} ${String(step)}`);
    return Promise.resolve({ ...emptyUndoState, ran });
  };
  return { asked, undo: answer("undo"), redo: answer("redo") };
}

describe("the undo toast", () => {
  it("offers 復原 after an action and runs it for its own step", () => {
    const ran: string[] = [];
    const toast = undoToast(news(1, "done", "刪除註記"), (action, about) => ran.push(`${action} ${String(about.step)}`));
    expect(toast.message).toBe("已刪除註記");
    expect(toast.action?.label).toBe("復原");
    expect(toast.action?.testId).toBe("toast-undo");
    toast.action?.run();
    expect(ran).toEqual(["undo 3"]);
  });

  it("offers 重做 after an undo", () => {
    const ran: string[] = [];
    const toast = undoToast(news(2, "undone", "刪除註記", ["annotations"]), (action) => ran.push(action));
    expect(toast.message).toBe("已復原：刪除註記");
    expect(toast.action).toMatchObject({ label: "重做", testId: "toast-redo" });
    toast.action?.run();
    expect(ran).toEqual(["redo"]);
  });

  it("offers nothing when a step could not be undone", () => {
    const toast = undoToast(news(2, "skipped", "加入找到的論文", [], ["加入找到的論文"]), () => undefined);
    expect(toast).toEqual({ message: "「加入找到的論文」無法復原：這篇論文之後加了內容" });
  });

  it("asks main for the toast's own step and says so when that step is no longer the next one", async () => {
    const shown: ToastRequest[] = [];
    const stale = bridge(false);
    await runOwnStep(stale, "undo", news(1, "done", "匯入 3 篇論文"), (request) => shown.push(request));
    expect(stale.asked).toEqual(["undo 3"]);
    expect(shown).toEqual([{ message: "「匯入 3 篇論文」已無法復原" }]);
    const fresh = bridge(true);
    await runOwnStep(fresh, "redo", news(2, "undone", "刪除註記"), (request) => shown.push(request));
    expect(fresh.asked).toEqual(["redo 3"]);
    expect(shown).toHaveLength(1);
  });

  it("reloads the reader's marks only when an undo or redo changed annotations", () => {
    expect(marksChangedBy(news(2, "undone", "刪除註記", ["annotations"]))).toBe(true);
    expect(marksChangedBy(news(3, "redone", "確認論點", ["claims"]))).toBe(false);
    expect(marksChangedBy(news(1, "done", "刪除註記", ["annotations"]))).toBe(false);
  });

  it("shows only news newer than what the window already saw", () => {
    expect(freshNews(null, 0)).toBe(false);
    expect(freshNews(news(4, "done", "x"), 4)).toBe(false);
    expect(freshNews(news(5, "done", "x"), 4)).toBe(true);
  });
});
