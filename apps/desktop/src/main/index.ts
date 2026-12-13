import { join } from "node:path";
import { LocalFolderStore } from "@kowhai/sync";
import { app, BrowserWindow, ipcMain, nativeImage } from "electron";
import { ipcChannels } from "../shared/bridge";
import { appIconPath } from "./app-icon";
import { runSelfTest } from "./agent-self-test";
import { LibraryHost } from "./library-host";

const syncIntervalMs = 60_000;

function loadAppIcon(): Electron.NativeImage {
  return nativeImage.createFromPath(appIconPath(app.getAppPath()));
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    title: "Kowhai",
    icon: loadAppIcon(),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      additionalArguments: [`--kowhai-version=${app.getVersion()}`],
    },
  });
  window.once("ready-to-show", () => {
    window.show();
  });
  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  const loaded = devServerUrl === undefined
    ? window.loadFile(join(__dirname, "../renderer/index.html"))
    : window.loadURL(devServerUrl);
  loaded.catch((error: unknown) => {
    console.error("Failed to load the renderer", error);
    app.exit(1);
  });
}

async function openLibrary(): Promise<LibraryHost> {
  const folder = process.env["KOWHAI_SYNC_FOLDER"];
  const store = folder === undefined || folder === "" ? undefined : new LocalFolderStore(folder);
  return LibraryHost.open({ dataDir: app.getPath("userData"), mode: "folder", store });
}

function serveLibrary(host: LibraryHost): void {
  ipcMain.handle(ipcChannels.libraryGetNote, () => host.note);
  ipcMain.handle(ipcChannels.librarySetNote, (_event, note: unknown) => {
    if (typeof note !== "string") {
      throw new TypeError("The note must be a string");
    }
    host.setNote(note);
  });
  ipcMain.handle(ipcChannels.syncNow, () => host.syncNow());
  ipcMain.handle(ipcChannels.syncStatus, () => host.status);
  host.onNoteChanged((note) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(ipcChannels.libraryNoteChanged, note);
    }
  });
  if (host.status.mode !== "off") {
    const timer = setInterval(() => {
      void host.syncNow();
    }, syncIntervalMs);
    app.on("before-quit", () => {
      clearInterval(timer);
    });
  }
  let closing = false;
  app.on("before-quit", (event) => {
    if (closing) {
      return;
    }
    closing = true;
    event.preventDefault();
    host
      .close()
      .catch((error: unknown) => {
        console.error("Failed to save the library on quit", error);
      })
      .finally(() => {
        app.quit();
      });
  });
}

ipcMain.handle(ipcChannels.agentSelfTest, () => runSelfTest(process.env));

app
  .whenReady()
  .then(async () => {
    if (!app.isPackaged) {
      app.dock?.setIcon(loadAppIcon());
    }
    serveLibrary(await openLibrary());
    createWindow();
  })
  .catch((error: unknown) => {
    console.error("Failed to start", error);
    app.exit(1);
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (app.isReady() && BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
