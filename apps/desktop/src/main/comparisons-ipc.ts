import { extname, join } from "node:path";
import { app, BrowserWindow, dialog } from "electron";
import type { ComparisonExportDeps } from "./comparison-calls";
import { writeAtomically } from "./write-atomically";

export const comparisonExportFolderEnv = "KOWHAI_COMPARISON_EXPORT_FOLDER";

function filterFor(suggestedName: string): Electron.FileFilter {
  return extname(suggestedName) === ".csv" ? { name: "CSV", extensions: ["csv"] } : { name: "Markdown", extensions: ["md"] };
}

async function chooseFile(suggestedName: string): Promise<string | undefined> {
  const preset = process.env[comparisonExportFolderEnv];
  if (preset !== undefined && preset !== "") {
    return join(preset, suggestedName);
  }
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const options: Electron.SaveDialogOptions = {
    title: "匯出比較表",
    buttonLabel: "匯出",
    defaultPath: join(app.getPath("documents"), suggestedName),
    filters: [filterFor(suggestedName)],
    properties: ["createDirectory", "showOverwriteConfirmation"],
  };
  const picked = window === undefined ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(window, options);
  return picked.canceled || picked.filePath === "" ? undefined : picked.filePath;
}

export const electronComparisonExport: ComparisonExportDeps = {
  chooseFile,
  writeText: (path, text) => writeAtomically(path, text),
};
