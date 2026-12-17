import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  ipcChannels,
  isAgentSelfTestResult,
  isGoogleAccountStatus,
  isLibraryChange,
  isSyncOverview,
  isSyncStatus,
  type AgentSelfTestResult,
  type GoogleAccountStatus,
  type KowhaiBridge,
  type LibraryChange,
  type SyncOverview,
  type SyncStatus,
} from "../shared/bridge";
import { parseAnnotationId, parsePaper, parseRecord, readerChannels, type ReaderAnnotationRecord, type ReaderBridge } from "../shared/reader";

const versionFlag = "--kowhai-version=";

function readVersion(argv: readonly string[]): string {
  const version = argv.find((arg) => arg.startsWith(versionFlag))?.slice(versionFlag.length);
  if (version === undefined || version === "") {
    throw new Error(`Missing ${versionFlag} argument; main must pass app.getVersion() through additionalArguments`);
  }
  return version;
}

async function invokeStatus(channel: string): Promise<SyncStatus> {
  const value: unknown = await ipcRenderer.invoke(channel);
  if (!isSyncStatus(value)) {
    throw new Error("Main returned an unexpected sync status");
  }
  return value;
}

async function invokeOverview(channel: string, ...args: readonly unknown[]): Promise<SyncOverview> {
  const value: unknown = await ipcRenderer.invoke(channel, ...args);
  if (!isSyncOverview(value)) {
    throw new Error("Main returned an unexpected sync overview");
  }
  return value;
}

async function invokeGoogle(channel: string): Promise<GoogleAccountStatus> {
  const value: unknown = await ipcRenderer.invoke(channel);
  if (!isGoogleAccountStatus(value)) {
    throw new Error("Main returned an unexpected Google sign-in status");
  }
  return value;
}

async function invokeRecord(channel: string, request: unknown): Promise<ReaderAnnotationRecord> {
  const record = parseRecord(await ipcRenderer.invoke(channel, request));
  if (record === undefined) {
    throw new Error("Main returned an unexpected annotation");
  }
  return record;
}

const reader: ReaderBridge = {
  openPaper: async (request) => {
    const paper = parsePaper(await ipcRenderer.invoke(readerChannels.openPaper, request));
    if (paper === undefined) {
      throw new Error("Main returned an unexpected paper");
    }
    return paper;
  },
  addAnnotation: (request) => invokeRecord(readerChannels.addAnnotation, request),
  updateAnnotation: (request) => invokeRecord(readerChannels.updateAnnotation, request),
  removeAnnotation: async (id) => {
    const checked = parseAnnotationId(id);
    if (checked === undefined) {
      throw new TypeError("An annotation id must be a non-empty string");
    }
    await ipcRenderer.invoke(readerChannels.removeAnnotation, checked);
  },
};

const bridge: KowhaiBridge = {
  platform: process.platform,
  version: readVersion(process.argv),
  agent: {
    selfTest: async (): Promise<AgentSelfTestResult> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.agentSelfTest);
      if (!isAgentSelfTestResult(value)) {
        throw new Error("Main returned an unexpected agent self-test result");
      }
      return value;
    },
  },
  library: {
    getNote: async (): Promise<string> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.libraryGetNote);
      if (typeof value !== "string") {
        throw new Error("Main returned an unexpected note");
      }
      return value;
    },
    setNote: async (note: string): Promise<void> => {
      await ipcRenderer.invoke(ipcChannels.librarySetNote, note);
    },
    syncNow: () => invokeStatus(ipcChannels.syncNow),
    getSyncStatus: () => invokeStatus(ipcChannels.syncStatus),
    onNoteChanged: (listener: (note: string) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, note: unknown): void => {
        if (typeof note === "string") {
          listener(note);
        }
      };
      ipcRenderer.on(ipcChannels.libraryNoteChanged, handler);
      return () => {
        ipcRenderer.off(ipcChannels.libraryNoteChanged, handler);
      };
    },
    onChanged: (listener: (change: LibraryChange) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, change: unknown): void => {
        if (isLibraryChange(change)) {
          listener(change);
        }
      };
      ipcRenderer.on(ipcChannels.libraryChanged, handler);
      return () => {
        ipcRenderer.off(ipcChannels.libraryChanged, handler);
      };
    },
  },
  libraryDoc: {
    state: async (): Promise<Uint8Array> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.libraryDocState);
      if (!(value instanceof Uint8Array)) {
        throw new Error("Main returned an unexpected library state");
      }
      return value;
    },
    applyNoteEdit: async (update: Uint8Array): Promise<boolean> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.libraryDocApplyNoteEdit, update);
      return value === true;
    },
    onUpdate: (listener: (update: Uint8Array) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, update: unknown): void => {
        if (update instanceof Uint8Array) {
          listener(update);
        }
      };
      ipcRenderer.on(ipcChannels.libraryDocUpdate, handler);
      return () => {
        ipcRenderer.off(ipcChannels.libraryDocUpdate, handler);
      };
    },
  },
  google: {
    status: () => invokeGoogle(ipcChannels.googleStatus),
    signIn: () => invokeGoogle(ipcChannels.googleSignIn),
    signOut: () => invokeGoogle(ipcChannels.googleSignOut),
  },
  sync: {
    overview: () => invokeOverview(ipcChannels.syncOverview),
    setAutoSync: (on: boolean) => invokeOverview(ipcChannels.syncSetAuto, on),
    onChanged: (listener: (overview: SyncOverview) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, overview: unknown): void => {
        if (isSyncOverview(overview)) {
          listener(overview);
        }
      };
      ipcRenderer.on(ipcChannels.syncChanged, handler);
      return () => {
        ipcRenderer.off(ipcChannels.syncChanged, handler);
      };
    },
  },
  reader,
};

contextBridge.exposeInMainWorld("kowhai", bridge);
