import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { versionChannels, type ExportOutcome } from "../shared/versions";
import { VersionsService, type VersionsHost } from "./versions-service";

const autoEveryMs = 10 * 60_000;

async function chooseFolder(): Promise<string | undefined> {
  const preset = process.env["KOWHAI_EXPORT_FOLDER"];
  if (preset !== undefined && preset !== "") {
    return preset;
  }
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const options: Electron.OpenDialogOptions = {
    title: "匯出書庫到資料夾",
    buttonLabel: "匯出到這裡",
    properties: ["openDirectory", "createDirectory"],
  };
  const picked = window === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
  return picked.canceled ? undefined : picked.filePaths[0];
}

function logFailure(what: string): (error: unknown) => void {
  return (error: unknown) => {
    console.error(`Failed to ${what}`, error);
  };
}

export function serveVersions(host: VersionsHost, onRestored: () => void = () => undefined): VersionsService {
  const service = new VersionsService({
    host,
    dir: join(app.getPath("userData"), "versions"),
    onChanged: () => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(versionChannels.changed);
      }
    },
  });
  ipcMain.handle(versionChannels.list, () => service.list());
  ipcMain.handle(versionChannels.save, (_event, label: unknown) => {
    if (typeof label !== "string") {
      throw new TypeError("The version label must be a string");
    }
    return service.save(label);
  });
  ipcMain.handle(versionChannels.restore, async (_event, id: unknown) => {
    if (typeof id !== "string") {
      throw new TypeError("The version id must be a string");
    }
    const outcome = await service.restore(id);
    if (outcome.ok) {
      onRestored();
    }
    return outcome;
  });
  ipcMain.handle(versionChannels.exportFolder, async (): Promise<ExportOutcome> => {
    const parent = await chooseFolder();
    if (parent === undefined) {
      return { ok: false, cancelled: true, message: "" };
    }
    try {
      return await service.exportTo(parent);
    } catch (error) {
      return { ok: false, cancelled: false, message: error instanceof Error ? error.message : "The export failed" };
    }
  });

  service.saveAuto().catch(logFailure("save a version at start"));
  const timer = setInterval(() => {
    service.saveAuto().catch(logFailure("save an automatic version"));
  }, autoEveryMs);
  timer.unref();
  app.on("before-quit", () => {
    clearInterval(timer);
  });
  return service;
}
