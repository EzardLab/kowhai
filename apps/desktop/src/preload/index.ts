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
import { isReviewOutcome, isReviewPapers, reviewChannels, type ReviewOutcome } from "../shared/review";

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

async function invokeReviewOutcome(channel: string, input: unknown): Promise<ReviewOutcome> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isReviewOutcome(value)) {
    throw new Error("Main returned an unexpected review outcome");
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
  review: {
    list: async () => {
      const value: unknown = await ipcRenderer.invoke(reviewChannels.list);
      if (!isReviewPapers(value)) {
        throw new Error("Main returned an unexpected review list");
      }
      return value;
    },
    confirm: (claimId: string, text?: string) => invokeReviewOutcome(reviewChannels.confirm, text === undefined ? { claimId } : { claimId, text }),
    reject: (claimId: string, reason: string) => invokeReviewOutcome(reviewChannels.reject, { claimId, reason }),
  },
};

contextBridge.exposeInMainWorld("kowhai", bridge);
