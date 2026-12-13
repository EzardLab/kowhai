import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  ipcChannels,
  isAgentSelfTestResult,
  isGoogleAccountStatus,
  isSyncStatus,
  type AgentSelfTestResult,
  type GoogleAccountStatus,
  type KowhaiBridge,
  type SyncStatus,
} from "../shared/bridge";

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

async function invokeGoogle(channel: string): Promise<GoogleAccountStatus> {
  const value: unknown = await ipcRenderer.invoke(channel);
  if (!isGoogleAccountStatus(value)) {
    throw new Error("Main returned an unexpected Google sign-in status");
  }
  return value;
}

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
};

contextBridge.exposeInMainWorld("kowhai", bridge);
