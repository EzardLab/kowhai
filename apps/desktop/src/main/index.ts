import { join } from "node:path";
import { createMetadataLookup, fetchHttp } from "@kowhai/importer";
import { LocalFolderStore, LocalPaperFiles, googleAuthorizeUrl } from "@kowhai/sync";
import { app, BrowserWindow, ipcMain, nativeImage, powerMonitor, safeStorage, shell } from "electron";
import { ipcChannels } from "../shared/bridge";
import { appIconPath } from "./app-icon";
import { runSelfTest } from "./agent-self-test";
import { prepareAgentFolder } from "./agent-folder";
import { AgentTerminals } from "./agent-terminal";
import { serveAgentTerminals } from "./agent-terminal-ipc";
import { agentTerminalStarter } from "./start-agent-terminal";
import { builtGoogleOAuthClient } from "./built-google-oauth-client";
import { AccountBindingFile } from "./account-binding-file";
import { GoogleAccount } from "./google-account";
import { GoogleTokenStore, type SecretCipher } from "./google-token-store";
import { collectionCall } from "./collection-calls";
import { broadcastLibraryChanges, serveLibraryCall } from "./library-calls";
import { listPapersCall } from "./library-papers";
import { importExportFileCall, importIdentifiersCall, importPdfCall } from "./import-calls";
import { LibraryHost } from "./library-host";
import { readPdfPages } from "./pdf-page-reader";
import { serveVersions } from "./versions-ipc";
import { serveReview } from "./review-calls";
import { FindPapersService, findPapersLookup, serveFindPapers } from "./find-papers-calls";
import { LibraryMirror } from "./library-mirror";
import { addSampleLibrary, sampleLibraryEnv } from "./sample-library";
import { serveReader } from "./reader-calls";
import { loadAutoSync, saveAutoSync } from "./sync-settings";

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

const sendUnsyncedEditOnQuitMs = 5_000;
const waitForAgentsOnQuitMs = 5_000;

const systemCipher: SecretCipher = {
  available: async () =>
    (await safeStorage.isAsyncEncryptionAvailable()) &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
  encrypt: (plain) => safeStorage.encryptStringAsync(plain),
  decrypt: async (sealed) => {
    const opened = await safeStorage.decryptStringAsync(sealed);
    return { value: opened.result, shouldReEncrypt: opened.shouldReEncrypt };
  },
};

async function openGoogleSignInPage(url: string): Promise<void> {
  if (!url.startsWith(`${googleAuthorizeUrl}?`)) {
    throw new Error("Refusing to open a sign-in page that is not Google's");
  }
  await shell.openExternal(url);
}

function testSchedule(intervalMs: string | undefined): { readonly intervalMs?: number } {
  const parsed = Number(intervalMs);
  return Number.isInteger(parsed) && parsed > 0 ? { intervalMs: parsed } : {};
}

async function openLibrary(): Promise<{ readonly host: LibraryHost; readonly account: GoogleAccount }> {
  const dataDir = app.getPath("userData");
  const folder = process.env["KOWHAI_SYNC_FOLDER"];
  const useFolder = folder !== undefined && folder !== "";
  const host = await LibraryHost.open({
    dataDir,
    mode: "folder",
    store: useFolder ? new LocalFolderStore(folder) : undefined,
    ...(useFolder ? { paperStore: new LocalPaperFiles(join(folder, "papers")) } : {}),
    autoSync: await loadAutoSync(dataDir),
    schedule: useFolder ? testSchedule(process.env["KOWHAI_SYNC_INTERVAL_MS"]) : {},
  });
  const account = new GoogleAccount({
    client: useFolder ? undefined : builtGoogleOAuthClient(),
    tokens: new GoogleTokenStore(dataDir, systemCipher),
    binding: new AccountBindingFile(dataDir),
    host,
    openUrl: openGoogleSignInPage,
    unavailableMessage: useFolder
      ? "Syncing through a test folder instead of Google Drive."
      : "This build has no Google sign-in client.",
  });
  await account.start();
  return { host, account };
}

function sendToWindows(channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, value);
  }
}

function serveSync(host: LibraryHost): void {
  ipcMain.handle(ipcChannels.syncNow, () => host.syncNow());
  ipcMain.handle(ipcChannels.syncStatus, () => host.status);
  ipcMain.handle(ipcChannels.syncOverview, () => host.overview);
  ipcMain.handle(ipcChannels.syncSetAuto, async (_event, on: unknown) => {
    if (typeof on !== "boolean") {
      throw new TypeError("Automatic sync must be on or off");
    }
    await saveAutoSync(app.getPath("userData"), on);
    return host.setAutoSync(on);
  });
  host.onSyncChanged((overview) => {
    sendToWindows(ipcChannels.syncChanged, overview);
  });
  powerMonitor.on("resume", () => {
    host.networkBack();
  });
}

function serveLibrary(host: LibraryHost, account: GoogleAccount): void {
  ipcMain.handle(ipcChannels.googleStatus, () => account.status);
  ipcMain.handle(ipcChannels.googleSignIn, () => account.signIn());
  ipcMain.handle(ipcChannels.googleSignOut, () => account.signOut());
  ipcMain.handle(ipcChannels.libraryGetNote, () => host.note);
  ipcMain.handle(ipcChannels.librarySetNote, (_event, note: unknown) => {
    if (typeof note !== "string") {
      throw new TypeError("The note must be a string");
    }
    host.setNote(note);
  });
  serveLibraryDoc(host);
  serveSync(host);
  serveLibraryCall(ipcMain, host, listPapersCall);
  serveLibraryCall(ipcMain, host, collectionCall);
  serveReview(ipcMain, host);
  const findPapers = new FindPapersService(host, { lookup: findPapersLookup(process.env), env: process.env });
  serveFindPapers(ipcMain, host, findPapers);
  app.on("will-quit", () => findPapers.cancel());
  serveLibraryCall(ipcMain, host, importExportFileCall);
  const metadataLookup = createMetadataLookup(fetchHttp());
  serveLibraryCall(ipcMain, host, importIdentifiersCall(metadataLookup));
  serveLibraryCall(ipcMain, host, importPdfCall(readPdfPages, metadataLookup));
  serveReader(ipcMain, host);
  broadcastLibraryChanges(host, sendToWindows);
  host.onNoteChanged((note) => {
    sendToWindows(ipcChannels.libraryNoteChanged, note);
  });
  let closing = false;
  app.on("before-quit", (event) => {
    if (closing) {
      return;
    }
    closing = true;
    event.preventDefault();
    host
      .close({ sendUnsyncedEditForMs: sendUnsyncedEditOnQuitMs })
      .catch((error: unknown) => {
        console.error("Failed to save the library on quit", error);
      })
      .finally(() => {
        app.quit();
      });
  });
}

function serveLibraryDoc(host: LibraryHost): void {
  if (process.env[sampleLibraryEnv] === "1") {
    addSampleLibrary(host.library, host.owner());
  }
  const mirror = new LibraryMirror(host.library.doc);
  ipcMain.handle(ipcChannels.libraryDocState, () => mirror.state());
  ipcMain.handle(ipcChannels.libraryDocApplyNoteEdit, (_event, update: unknown) => mirror.applyNoteEdit(update));
  mirror.onUpdate((update) => {
    sendToWindows(ipcChannels.libraryDocUpdate, update);
  });
}

function serveTerminals(): void {
  const terminals = new AgentTerminals(
    agentTerminalStarter({
      prepareFolder: () =>
        prepareAgentFolder({
          dataFolder: app.getPath("userData"),
          runtime: process.execPath,
          script: join(__dirname, "library-command.js"),
          env: process.env,
        }),
      packagedPty: app.isPackaged ? join(process.resourcesPath, "node-pty") : undefined,
      env: process.env,
    }),
  );
  serveAgentTerminals(ipcMain, terminals);
  let waited = false;
  app.on("will-quit", (event) => {
    if (waited || !terminals.anyRunning) {
      return;
    }
    event.preventDefault();
    waited = true;
    void terminals.closeAll(waitForAgentsOnQuitMs).then(() => {
      if (terminals.anyRunning) {
        app.exit(0);
      } else {
        app.quit();
      }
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
    const { host, account } = await openLibrary();
    serveLibrary(host, account);
    serveVersions(host);
    serveTerminals();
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
