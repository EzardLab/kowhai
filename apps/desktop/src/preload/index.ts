import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import {
  ipcChannels,
  isAgentSelfTestResult,
  isGoogleAccountStatus,
  isLibraryChange,
  isLibraryPapersSnapshot,
  isSyncOverview,
  isSyncStatus,
  type AgentSelfTestResult,
  type GoogleAccountStatus,
  type KowhaiBridge,
  type LibraryChange,
  type LibraryPapersSnapshot,
  type SyncOverview,
  type SyncStatus,
} from "../shared/bridge";
import {
  isExportOutcome,
  isRestoreOutcome,
  isVersionList,
  isVersionSummary,
  versionChannels,
  type ExportOutcome,
  type RestoreOutcome,
  type VersionSummary,
} from "../shared/versions";
import { isReviewOutcome, isReviewPapers, reviewChannels, type ReviewOutcome } from "../shared/review";
import { classifyChannels, isClassifyOutcome, isClassifySuggestions, type ClassifyOutcome } from "../shared/classify";
import { importChannels, isAttachPdfResult, isImportReport, type ImportReport } from "../shared/import-api";
import { collectionChannel, isCollectionOutcome, type CollectionAction, type CollectionOutcome } from "../shared/collections-api";
import { isReadingStatusOutcome, readingStatusChannel, type ReadingStatusAction, type ReadingStatusOutcome } from "../shared/reading-status-api";
import { isPaperDetailsOutcome, isPaperDetailsView, paperDetailsChannels, type PaperDetailsChange, type PaperDetailsOutcome, type PaperDetailsView } from "../shared/paper-details-api";
import { agentTerminal } from "./agent-terminal";
import { citations } from "./citations";
import { claims } from "./claims";
import { comparisons } from "./comparisons";
import { summaries } from "./summaries";
import { findPapers } from "./find-papers";
import { search } from "./search";
import { tasks } from "./tasks";
import { undo } from "./undo";
import { parseAnnotationId, parsePaper, parsePaperId, parseRecord, parseStoredPaperResult, readerChannels, type ReaderAnnotationRecord, type ReaderBridge } from "../shared/reader";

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

async function invokeClassifyOutcome(channel: string, input: unknown): Promise<ClassifyOutcome> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isClassifyOutcome(value)) {
    throw new Error("Main returned an unexpected classify outcome");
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

async function invokeImport(channel: string, input: unknown): Promise<ImportReport> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isImportReport(value)) {
    throw new Error("Main returned an unexpected import report");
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
  openStoredPaper: async (paperId) => {
    const checked = parsePaperId(paperId);
    if (checked === undefined) {
      throw new TypeError("A paper id must be a non-empty string");
    }
    const result = parseStoredPaperResult(await ipcRenderer.invoke(readerChannels.openStoredPaper, checked));
    if (result === undefined) {
      throw new Error("Main returned an unexpected stored paper");
    }
    return result;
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
  agentTerminal,
  undo,
  library: {
    listPapers: async (): Promise<LibraryPapersSnapshot> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.libraryListPapers);
      if (!isLibraryPapersSnapshot(value)) {
        throw new Error("Main returned an unexpected list of papers");
      }
      return value;
    },
    changeCollection: async (action: CollectionAction): Promise<CollectionOutcome> => {
      const value: unknown = await ipcRenderer.invoke(collectionChannel, action);
      if (!isCollectionOutcome(value)) {
        throw new Error("Main returned an unexpected folder outcome");
      }
      return value;
    },
    changeReadingStatus: async (action: ReadingStatusAction): Promise<ReadingStatusOutcome> => {
      const value: unknown = await ipcRenderer.invoke(readingStatusChannel, action);
      if (!isReadingStatusOutcome(value)) {
        throw new Error("Main returned an unexpected reading status outcome");
      }
      return value;
    },
    paperDetails: async (paperId: string): Promise<PaperDetailsView | null> => {
      const value: unknown = await ipcRenderer.invoke(paperDetailsChannels.read, paperId);
      if (!isPaperDetailsView(value)) {
        throw new Error("Main returned unexpected paper details");
      }
      return value;
    },
    editPaperDetails: async (change: PaperDetailsChange): Promise<PaperDetailsOutcome> => {
      const value: unknown = await ipcRenderer.invoke(paperDetailsChannels.edit, change);
      if (!isPaperDetailsOutcome(value)) {
        throw new Error("Main returned an unexpected outcome for the paper details");
      }
      return value;
    },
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
    openDrive: () => invokeGoogle(ipcChannels.googleOpenDrive),
  },
  versions: {
    list: async (): Promise<readonly VersionSummary[]> => {
      const value: unknown = await ipcRenderer.invoke(versionChannels.list);
      if (!isVersionList(value)) {
        throw new Error("Main returned an unexpected version list");
      }
      return value;
    },
    save: async (label: string): Promise<VersionSummary> => {
      const value: unknown = await ipcRenderer.invoke(versionChannels.save, label);
      if (!isVersionSummary(value)) {
        throw new Error("Main returned an unexpected version");
      }
      return value;
    },
    restore: async (id: string): Promise<RestoreOutcome> => {
      const value: unknown = await ipcRenderer.invoke(versionChannels.restore, id);
      if (!isRestoreOutcome(value)) {
        throw new Error("Main returned an unexpected restore result");
      }
      return value;
    },
    exportFolder: async (): Promise<ExportOutcome> => {
      const value: unknown = await ipcRenderer.invoke(versionChannels.exportFolder);
      if (!isExportOutcome(value)) {
        throw new Error("Main returned an unexpected export result");
      }
      return value;
    },
    onChanged: (listener: () => void): (() => void) => {
      const handler = (): void => {
        listener();
      };
      ipcRenderer.on(versionChannels.changed, handler);
      return () => {
        ipcRenderer.off(versionChannels.changed, handler);
      };
    },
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
  classify: {
    pending: async () => {
      const value: unknown = await ipcRenderer.invoke(classifyChannels.pending);
      if (!isClassifySuggestions(value)) {
        throw new Error("Main returned an unexpected list of folder suggestions");
      }
      return value;
    },
    accept: (suggestionId: string) => invokeClassifyOutcome(classifyChannels.accept, suggestionId),
    reject: (suggestionId: string, reason: string) => invokeClassifyOutcome(classifyChannels.reject, { suggestionId, reason }),
  },
  findPapers,
  claims,
  summaries,
  tasks,
  comparisons,
  importer: {
    pathOf: (file) => webUtils.getPathForFile(file),
    exportFile: (input) => invokeImport(importChannels.exportFile, input),
    identifiers: (text) => invokeImport(importChannels.identifiers, text),
    pdf: (input) => invokeImport(importChannels.pdf, input),
    attachPdf: async (input) => {
      const value: unknown = await ipcRenderer.invoke(importChannels.attachPdf, input);
      if (!isAttachPdfResult(value)) {
        throw new Error("Main returned an unexpected result for the PDF");
      }
      return value;
    },
  },
  reader,
  search,
  citations,
};

contextBridge.exposeInMainWorld("kowhai", bridge);
