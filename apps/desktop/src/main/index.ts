import { join } from "node:path";
import { createMetadataLookup, fetchHttp } from "@kowhai/importer";
import { driveFolderPage, googleAuthorizeUrl } from "@kowhai/sync";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, screen, shell } from "electron";
import { ipcChannels } from "../shared/bridge";
import { tasksChangedChannel } from "../shared/tasks";
import { AgentSocketServer, libraryAgentCall } from "./agent-socket";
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
import { agentClassifyCalls, serveClassify } from "./classify-calls";
import { collectionCall } from "./collection-calls";
import { readingStatusCall } from "./reading-status-calls";
import { editPaperDetailsCall, paperDetailsCall } from "./paper-details-calls";
import { comparisonListCall, serveComparisons } from "./comparison-calls";
import { CompareService, compareFillJobCall, serveCompareFill } from "./compare-calls";
import { electronComparisonExport } from "./comparisons-ipc";
import { folderChangesCall } from "./folder-change-calls";
import { broadcastLibraryChanges, serveLibraryCall } from "./library-calls";
import { listPapersCall } from "./library-papers";
import { attachPdfCall, importExportFileCall, importIdentifiersCall, importPdfCall } from "./import-calls";
import { LibraryHost } from "./library-host";
import { syncChoiceOf, syncStoresFor, type SyncChoice } from "./sync-remote";
import { processIsAlive, waitForLibraryLock, type LibraryLock } from "./library-lock";
import { holdQuitUntilStepsEnd } from "./quit-steps";
import { pdfImportReader, pdfPageReader } from "./pdf-page-reader";
import { PdfParseClient } from "./pdf-parse-client";
import { spawnPdfWorker } from "./pdf-worker-spawn";
import { serveSearch } from "./search-calls";
import { serveVersions } from "./versions-ipc";
import { serveReview } from "./review-calls";
import { ClaimsService, serveClaims } from "./claims-calls";
import { FindPapersService, findPapersLookup, serveFindPapers } from "./find-papers-calls";
import { extractClaimsJobCall, findPapersJobCall } from "./agent-job-calls";
import { relatedPapersCall } from "./related-papers-calls";
import { JobScheduler, stopJobsForQuit } from "./job-scheduler";
import { tasksCall, tasksStopAllCall, tasksStopCall } from "./tasks-calls";
import { SummaryService, serveSummaries, summarizeJobCall } from "./summary-calls";
import { LibraryMirror } from "./library-mirror";
import { addSampleLibrary, sampleLibraryEnv } from "./sample-library";
import { serveReader } from "./reader-calls";
import { serveCitations } from "./citation-calls";
import { electronCitationDeps } from "./citations-ipc";
import { loadAutoSync, saveAutoSync } from "./sync-settings";
import { loadWindowPlace, reachableBounds, saveWindowPlace } from "./window-place";
import { appMenu } from "./edit-menu";
import type { UndoHistory } from "./undo-history";
import { libraryUndoHistory, personIpc, serveUndo } from "./undo-ipc";

const pdfParser = new PdfParseClient(spawnPdfWorker);
const { readPages: readPdfPages, readPageCount: readPdfPageCount } = pdfPageReader(pdfParser);
const pdfImports = pdfImportReader(pdfParser);
app.on("will-quit", () => {
  pdfParser.close();
});

function loadAppIcon(): Electron.NativeImage {
  return nativeImage.createFromPath(appIconPath(app.getAppPath()));
}

function openingBounds(saved: Electron.Rectangle | undefined): Partial<Electron.Rectangle> {
  if (saved === undefined) {
    return { width: 1200, height: 800 };
  }
  const workAreas = screen.getAllDisplays().map((display) => display.workArea);
  return reachableBounds(saved, workAreas, screen.getPrimaryDisplay().workArea);
}

function createWindow(): void {
  const dataDir = app.getPath("userData");
  const place = loadWindowPlace(dataDir);
  const window = new BrowserWindow({
    ...openingBounds(place?.bounds),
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
    if (place?.maximized === true) {
      window.maximize();
    }
    window.show();
  });
  window.on("close", () => {
    try {
      saveWindowPlace(dataDir, { bounds: window.getNormalBounds(), maximized: window.isMaximized() });
    } catch (error) {
      console.error("Failed to save where the window was", error);
    }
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

async function openGooglePage(url: string): Promise<void> {
  if (!url.startsWith(`${googleAuthorizeUrl}?`) && !url.startsWith(driveFolderPage)) {
    throw new Error("Refusing to open a page that is not Google's sign-in or a Drive folder");
  }
  await shell.openExternal(url);
}

function testSchedule(intervalMs: string | undefined): { readonly intervalMs?: number } {
  const parsed = Number(intervalMs);
  return Number.isInteger(parsed) && parsed > 0 ? { intervalMs: parsed } : {};
}

function googleUnavailableMessage(choice: SyncChoice): string {
  switch (choice.kind) {
    case "folder":
      return "Syncing through a test folder instead of Google Drive.";
    case "cloud":
      return "Syncing through the Kowhai cloud instead of Google Drive.";
    case "drive":
      return "This build has no Google sign-in client.";
  }
}

const libraryLockWaitMs = 10_000;

async function takeLibraryLock(dataDir: string): Promise<LibraryLock> {
  const result = await waitForLibraryLock(dataDir, { pid: process.pid, isAlive: processIsAlive, waitMs: libraryLockWaitMs, pollMs: 250 });
  if (!result.ok) {
    const who = result.heldBy === undefined ? "Another program" : `Another program (process ${result.heldBy})`;
    throw new Error(`${who} is writing to the Kowhai library. Close it and open Kowhai again.`);
  }
  return result.lock;
}

async function openLibrary(): Promise<{ readonly host: LibraryHost; readonly account: GoogleAccount; readonly lock: LibraryLock }> {
  const chosen = syncChoiceOf(process.env);
  if (!chosen.ok) {
    throw new Error(chosen.message);
  }
  const dataDir = app.getPath("userData");
  const lock = await takeLibraryLock(dataDir);
  const stores = syncStoresFor(chosen.choice);
  const host = await LibraryHost.open({
    dataDir,
    mode: stores?.mode ?? "folder",
    store: stores?.store,
    ...(stores === undefined ? {} : { paperStore: stores.paperStore }),
    autoSync: await loadAutoSync(dataDir),
    schedule: stores === undefined ? {} : testSchedule(process.env["KOWHAI_SYNC_INTERVAL_MS"]),
  });
  const account = new GoogleAccount({
    client: stores === undefined ? builtGoogleOAuthClient() : undefined,
    tokens: new GoogleTokenStore(dataDir, systemCipher),
    binding: new AccountBindingFile(dataDir),
    host,
    openUrl: openGooglePage,
    unavailableMessage: googleUnavailableMessage(chosen.choice),
  });
  await account.start();
  return { host, account, lock };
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

interface AgentJobs {
  readonly scheduler: JobScheduler;
  readonly findPapers: FindPapersService;
  readonly claims: ClaimsService;
  readonly summaries: SummaryService;
  readonly compare: CompareService;
}

interface OpenLibrary {
  readonly host: LibraryHost;
  readonly history: UndoHistory;
  readonly jobs: AgentJobs;
  readonly account: GoogleAccount;
  readonly lock: LibraryLock;
  readonly agents: AgentSocketServer | undefined;
}

function agentJobs(host: LibraryHost): AgentJobs {
  const scheduler = new JobScheduler();
  const findPapers = new FindPapersService(host, { lookup: findPapersLookup(process.env), env: process.env }, scheduler);
  const claims = new ClaimsService(host, { readPages: readPdfPages, env: process.env }, scheduler);
  const summaries = new SummaryService(host, { readPages: readPdfPages, env: process.env }, scheduler);
  const compare = new CompareService(host, { readPages: readPdfPages, env: process.env }, scheduler);
  scheduler.onChange(() => {
    sendToWindows(tasksChangedChannel, null);
  });
  return { scheduler, findPapers, claims, summaries, compare };
}

async function startAgentSocket(host: LibraryHost, { scheduler, findPapers, claims, summaries, compare }: AgentJobs): Promise<AgentSocketServer | undefined> {
  try {
    return await AgentSocketServer.start({
      dataDir: app.getPath("userData"),
      pid: process.pid,
      calls: new Map([
        libraryAgentCall(host, listPapersCall),
        libraryAgentCall(host, agentClassifyCalls[0]),
        libraryAgentCall(host, agentClassifyCalls[1]),
        libraryAgentCall(host, folderChangesCall),
        libraryAgentCall(host, findPapersJobCall(findPapers)),
        libraryAgentCall(host, extractClaimsJobCall(claims)),
        libraryAgentCall(host, summarizeJobCall(summaries)),
        libraryAgentCall(host, compareFillJobCall(compare)),
        libraryAgentCall(host, comparisonListCall),
        libraryAgentCall(host, tasksCall(scheduler)),
      ]),
    });
  } catch (error) {
    console.error("Agents cannot reach the library this session", error);
    return undefined;
  }
}

function serveUndoMenu(history: UndoHistory): void {
  const actions = {
    undo: () => {
      history.undo();
    },
    redo: () => {
      history.redo();
    },
  };
  const showMenu = (): void => {
    Menu.setApplicationMenu(Menu.buildFromTemplate(appMenu(history.state, process.platform, actions)));
  };
  showMenu();
  serveUndo(ipcMain, history, (channel, state) => {
    sendToWindows(channel, state);
    showMenu();
  });
}

function serveLibrary({ host, history, jobs, account, lock, agents }: OpenLibrary): void {
  const person = personIpc(ipcMain, history);
  ipcMain.handle(ipcChannels.googleStatus, () => account.status);
  ipcMain.handle(ipcChannels.googleSignIn, () => account.signIn());
  ipcMain.handle(ipcChannels.googleSignOut, () => account.signOut());
  ipcMain.handle(ipcChannels.googleOpenDrive, () => account.openDrive());
  ipcMain.handle(ipcChannels.libraryGetNote, () => host.note);
  ipcMain.handle(ipcChannels.librarySetNote, (_event, note: unknown) => {
    if (typeof note !== "string") {
      throw new TypeError("The note must be a string");
    }
    host.setNote(note);
  });
  serveLibraryDoc(host);
  serveSync(host);
  serveLibraryCall(person, host, listPapersCall);
  serveLibraryCall(person, host, collectionCall);
  serveLibraryCall(person, host, readingStatusCall);
  serveLibraryCall(person, host, paperDetailsCall);
  serveLibraryCall(person, host, editPaperDetailsCall);
  serveReview(person, host);
  serveComparisons(person, host, electronComparisonExport);
  serveClassify(person, host);
  serveFindPapers(person, host, jobs.findPapers);
  serveLibraryCall(person, host, relatedPapersCall(jobs.findPapers, readPdfPages));
  serveClaims(person, host, jobs.claims);
  serveSummaries(person, host, jobs.summaries);
  serveCompareFill(person, host, jobs.compare);
  serveLibraryCall(person, host, tasksCall(jobs.scheduler));
  serveLibraryCall(person, host, tasksStopCall(jobs.scheduler));
  serveLibraryCall(person, host, tasksStopAllCall(jobs.scheduler));
  serveLibraryCall(person, host, importExportFileCall);
  const metadataLookup = createMetadataLookup(fetchHttp());
  serveLibraryCall(person, host, importIdentifiersCall(metadataLookup));
  serveLibraryCall(person, host, importPdfCall(pdfImports.readPages, pdfImports.readTitleHints, metadataLookup));
  serveLibraryCall(person, host, attachPdfCall(readPdfPageCount));
  serveReader(person, host);
  serveSearch(person, host, readPdfPages);
  serveCitations(person, host, electronCitationDeps);
  broadcastLibraryChanges(host, sendToWindows);
  host.onNoteChanged((note) => {
    sendToWindows(ipcChannels.libraryNoteChanged, note);
  });
  app.on(
    "before-quit",
    holdQuitUntilStepsEnd({
      steps: [
        { name: "AI jobs", run: () => stopJobsForQuit(jobs.scheduler) },
        { name: "agent socket", run: () => agents?.close() ?? Promise.resolve() },
        { name: "undo history", run: () => history.close() },
        { name: "library", run: () => host.close({ sendUnsyncedEditForMs: sendUnsyncedEditOnQuitMs }) },
        { name: "library lock", run: () => lock.release() },
      ],
      onError: (name, error) => {
        console.error(`Failed to close the ${name} on quit`, error);
      },
      quit: () => {
        app.quit();
      },
    }),
  );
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

const firstInstance = app.requestSingleInstanceLock();
if (!firstInstance) {
  app.quit();
}

app.on("second-instance", () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window === undefined) {
    return;
  }
  if (window.isMinimized()) {
    window.restore();
  }
  window.focus();
});

app
  .whenReady()
  .then(async () => {
    if (!firstInstance) {
      return;
    }
    if (!app.isPackaged) {
      app.dock?.setIcon(loadAppIcon());
    }
    const { host, account, lock } = await openLibrary();
    const jobs = agentJobs(host);
    const agents = await startAgentSocket(host, jobs);
    const history = libraryUndoHistory(host);
    serveUndoMenu(history);
    serveLibrary({ host, history, jobs, account, lock, agents });
    serveVersions(host, () => {
      history.clear();
    });
    serveTerminals();
    createWindow();
  })
  .catch((error: unknown) => {
    console.error("Failed to start", error);
    if (app.isPackaged) {
      dialog.showErrorBox("Kowhai could not start", error instanceof Error ? error.message : String(error));
    }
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
