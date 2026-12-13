import { join } from "node:path";
import { app, BrowserWindow, ipcMain, nativeImage } from "electron";
import { ipcChannels } from "../shared/bridge";
import { appIconPath } from "./app-icon";
import { runSelfTest } from "./agent-self-test";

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

ipcMain.handle(ipcChannels.agentSelfTest, () => runSelfTest(process.env));

app.whenReady().then(() => {
  if (!app.isPackaged) {
    app.dock?.setIcon(loadAppIcon());
  }
  createWindow();
}).catch((error: unknown) => {
  console.error("Failed to start", error);
  app.exit(1);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
