import type { MenuItemConstructorOptions } from "electron";
import { menuLabel, type UndoState } from "../shared/undo";

export interface UndoActions {
  readonly undo: () => void;
  readonly redo: () => void;
}

export function editMenu(state: UndoState, platform: NodeJS.Platform, actions: UndoActions): MenuItemConstructorOptions {
  return {
    label: "編輯",
    submenu: [
      {
        id: "library-undo",
        label: menuLabel("undo", state.undo),
        accelerator: "CmdOrCtrl+Z",
        registerAccelerator: false,
        enabled: state.undo !== null,
        click: actions.undo,
      },
      {
        id: "library-redo",
        label: menuLabel("redo", state.redo),
        accelerator: platform === "darwin" ? "Cmd+Shift+Z" : "Ctrl+Y",
        registerAccelerator: false,
        enabled: state.redo !== null,
        click: actions.redo,
      },
      { type: "separator" },
      { role: "undo", label: "復原輸入" },
      { role: "redo", label: "重做輸入" },
      { type: "separator" },
      { role: "cut", label: "剪下" },
      { role: "copy", label: "拷貝" },
      { role: "paste", label: "貼上" },
      { role: "selectAll", label: "全選" },
    ],
  };
}

export function appMenu(state: UndoState, platform: NodeJS.Platform, actions: UndoActions): MenuItemConstructorOptions[] {
  const edit = editMenu(state, platform, actions);
  const rest: MenuItemConstructorOptions[] = [{ role: "fileMenu" }, edit, { role: "viewMenu" }, { role: "windowMenu" }];
  return platform === "darwin" ? [{ role: "appMenu" }, ...rest] : rest;
}
