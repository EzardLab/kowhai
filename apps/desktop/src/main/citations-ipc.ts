import { join } from "node:path";
import { app, BrowserWindow, clipboard, dialog } from "electron";
import type { CitationDeps } from "./citation-calls";
import { writeAtomically } from "./write-atomically";

async function chooseNoteFile(suggestedName: string): Promise<string | undefined> {
  const preset = process.env["KOWHAI_NOTE_EXPORT_FOLDER"];
  if (preset !== undefined && preset !== "") {
    return join(preset, suggestedName);
  }
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const options: Electron.SaveDialogOptions = {
    title: "把筆記匯出成 Markdown",
    buttonLabel: "匯出",
    defaultPath: join(app.getPath("documents"), suggestedName),
    filters: [{ name: "Markdown", extensions: ["md"] }],
    properties: ["createDirectory", "showOverwriteConfirmation"],
  };
  const picked = window === undefined ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(window, options);
  return picked.canceled || picked.filePath === "" ? undefined : picked.filePath;
}

export const electronCitationDeps: CitationDeps = {
  writeClipboard: (text) => {
    clipboard.writeText(text);
  },
  chooseNoteFile,
  writeText: (path, text) => writeAtomically(path, text),
};
