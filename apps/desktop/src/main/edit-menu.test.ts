import { describe, expect, it } from "vitest";
import { appMenu, editMenu } from "./edit-menu";

const actions = { undo: () => undefined, redo: () => undefined };

function items(state: Parameters<typeof editMenu>[0], platform: NodeJS.Platform = "win32") {
  const submenu = editMenu(state, platform, actions).submenu;
  if (!Array.isArray(submenu)) {
    throw new Error("The edit menu has no items");
  }
  return submenu;
}

describe("the 編輯 menu", () => {
  it("names the step undo and redo would take, and greys them out when there is none", () => {
    const [undo, redo] = items({ undo: "刪除註記", redo: null, undoStep: null, redoStep: null, news: null });
    expect(undo).toMatchObject({ id: "library-undo", label: "復原「刪除註記」", enabled: true });
    expect(redo).toMatchObject({ id: "library-redo", label: "重做", enabled: false });
  });

  it("shows the keys without taking them, so a text field keeps its own undo", () => {
    const [undo, redo] = items({ undo: null, redo: "確認論點", undoStep: null, redoStep: null, news: null }, "darwin");
    expect(undo).toMatchObject({ accelerator: "CmdOrCtrl+Z", registerAccelerator: false, enabled: false });
    expect(redo).toMatchObject({ accelerator: "Cmd+Shift+Z", registerAccelerator: false, enabled: true });
    expect(items({ undo: null, redo: null, undoStep: null, redoStep: null, news: null }).map((item) => item.role)).toContain("undo");
  });

  it("calls main's undo and redo", () => {
    const undo = () => undefined;
    const redo = () => undefined;
    const submenu = editMenu({ undo: "a", redo: "b", undoStep: null, redoStep: null, news: null }, "linux", { undo, redo }).submenu;
    expect(Array.isArray(submenu) ? submenu.slice(0, 2).map((item) => item.click) : []).toEqual([undo, redo]);
  });

  it("puts the app menu first only on macOS", () => {
    expect(appMenu({ undo: null, redo: null, undoStep: null, redoStep: null, news: null }, "darwin", actions)[0]).toEqual({ role: "appMenu" });
    expect(appMenu({ undo: null, redo: null, undoStep: null, redoStep: null, news: null }, "win32", actions).map((menu) => menu.role ?? menu.label)).toEqual(["fileMenu", "編輯", "viewMenu", "windowMenu"]);
  });
});
