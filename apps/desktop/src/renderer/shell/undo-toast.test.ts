import { describe, expect, it } from "vitest";
import { freshNews, marksChangedBy, undoToast } from "./undo-toast";

describe("the undo toast", () => {
  it("offers 復原 after an action and runs it", () => {
    const ran: string[] = [];
    const toast = undoToast({ serial: 1, kind: "done", label: "刪除註記", parts: [] }, (action) => ran.push(action));
    expect(toast.message).toBe("已刪除註記");
    expect(toast.action?.label).toBe("復原");
    expect(toast.action?.testId).toBe("toast-undo");
    toast.action?.run();
    expect(ran).toEqual(["undo"]);
  });

  it("offers 重做 after an undo", () => {
    const ran: string[] = [];
    const toast = undoToast({ serial: 2, kind: "undone", label: "刪除註記", parts: ["annotations"] }, (action) => ran.push(action));
    expect(toast.message).toBe("已復原：刪除註記");
    expect(toast.action).toMatchObject({ label: "重做", testId: "toast-redo" });
    toast.action?.run();
    expect(ran).toEqual(["redo"]);
  });

  it("reloads the reader's marks only when an undo or redo changed annotations", () => {
    expect(marksChangedBy({ serial: 2, kind: "undone", label: "刪除註記", parts: ["annotations"] })).toBe(true);
    expect(marksChangedBy({ serial: 3, kind: "redone", label: "確認論點", parts: ["claims"] })).toBe(false);
    expect(marksChangedBy({ serial: 1, kind: "done", label: "刪除註記", parts: ["annotations"] })).toBe(false);
  });

  it("shows only news newer than what the window already saw", () => {
    expect(freshNews(null, 0)).toBe(false);
    expect(freshNews({ serial: 4, kind: "done", label: "x", parts: [] }, 4)).toBe(false);
    expect(freshNews({ serial: 5, kind: "done", label: "x", parts: [] }, 4)).toBe(true);
  });
});
