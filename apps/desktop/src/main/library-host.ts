import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { ensureMember, listPaperCollections, listPapers, openLibrary, replaceText, type Library, type Member } from "@kowhai/core";
import {
  LibrarySync,
  LocalPaperFiles,
  PaperFileSync,
  SyncScheduler,
  decodeDeviceFile,
  encodeDeviceFile,
  isValidDeviceId,
  paperFileHashes,
  sha256Of,
  syncOrigin,
  syncProblemOf,
  type ArrangeReport,
  type CollectionPlace,
  type PaperPlace,
  type PaperFileSyncResult,
  type RemotePaperFiles,
  type RemoteStore,
  type SchedulerTimers,
  type SyncReport,
  type SyncResult,
  type SyncRemote,
  type SyncSchedulerStatus,
} from "@kowhai/sync";
import { citationKeys } from "@kowhai/versions";
import * as Y from "yjs";
import type { LibraryChange, PaperSyncSummary, SyncMode, SyncOverview, SyncProgress, SyncStatus } from "../shared/bridge";
import { PaperFileGuard } from "./paper-file-guard";
import { writeAtomically } from "./write-atomically";

const libraryFile = "library.kowhai";
const deviceIdFile = "device-id";
const paperFilesFolder = "papers";
const noteName = "test-note";
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

export interface LibraryHostOptions {
  readonly dataDir: string;
  readonly mode: SyncMode;
  readonly store: RemoteStore | undefined;
  readonly paperStore?: RemotePaperFiles;
  readonly saveDelayMs?: number;
  readonly autoSync?: boolean;
  readonly timers?: SchedulerTimers;
  readonly schedule?: SyncSchedule;
}

export interface SyncSchedule {
  readonly afterEditMs?: number;
  readonly intervalMs?: number;
  readonly firstRetryMs?: number;
  readonly longestRetryMs?: number;
}

const stoppedSchedule: SyncSchedulerStatus = {
  running: false,
  syncing: false,
  lastSuccessAt: undefined,
  lastFailure: undefined,
  failuresInARow: 0,
  nextSyncAt: undefined,
};

function paperPlaces(library: Library): PaperPlace[] {
  const papers = listPapers(library);
  const keys = citationKeys(papers);
  return papers.flatMap((paper) => {
    const name = keys.get(paper.id);
    return paper.sha256 === undefined || name === undefined ? [] : [{ paperId: paper.id, sha256: paper.sha256, name }];
  });
}

function collectionPlaces(library: Library): CollectionPlace[] {
  return listPaperCollections(library).map(({ id, name, parentId, paperIds }) => ({ collectionId: id, name, parentId, paperIds }));
}

function describeArranged(report: ArrangeReport | undefined): string {
  if (report === undefined || (report.changed === 0 && report.waiting === 0 && report.problem === undefined)) {
    return "";
  }
  const problem = report.problem === undefined ? "" : ` ${report.problem}`;
  return ` Drive folders: ${String(report.changed)} file(s) put in place, ${String(report.waiting)} waiting.${problem}`;
}

function describeResult(result: SyncResult, papers: PaperFileSyncResult | undefined, arranged: ArrangeReport | undefined): string {
  return result.ok ? `${describeSynced(result, papers)}${describeArranged(arranged)}` : result.message;
}

function describeSynced(result: SyncReport, papers: PaperFileSyncResult | undefined): string {
  const library = `Synced. Read ${String(result.downloaded.length)} device file(s), ${result.uploaded ? "uploaded" : "nothing to upload"}, ${String(result.storeCalls)} store call(s).`;
  if (papers === undefined) {
    return library;
  }
  if (!papers.ok) {
    return `${library} Paper files: ${papers.message}`;
  }
  const problems = papers.missing.length + papers.damaged.length;
  return `${library} Paper files: ${String(papers.uploaded.length)} uploaded, ${String(papers.downloaded.length)} downloaded${problems === 0 ? "" : `, ${String(problems)} not available`}.`;
}

function remoteOf(mode: SyncMode): SyncRemote {
  return mode === "off" ? "folder" : mode;
}

function summarizePapers(papers: PaperFileSyncResult | undefined, remote: SyncRemote): PaperSyncSummary | null {
  if (papers === undefined) {
    return null;
  }
  if (!papers.ok) {
    return {
      uploaded: papers.uploaded.length,
      downloaded: papers.downloaded.length,
      notUploadedYet: 0,
      damaged: 0,
      failed: papers.failedFiles.length,
      problem: syncProblemOf(papers, remote),
    };
  }
  return {
    uploaded: papers.uploaded.length,
    downloaded: papers.downloaded.length,
    notUploadedYet: papers.missing.length,
    damaged: papers.damaged.length,
    failed: 0,
    problem: null,
  };
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && Reflect.get(error, "code") === "ENOENT";
}

async function readOptional(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
}

async function loadDeviceId(dataDir: string): Promise<string> {
  const path = join(dataDir, deviceIdFile);
  const saved = (await readOptional(path))?.toString("utf8").trim();
  if (saved !== undefined && isValidDeviceId(saved)) {
    return saved;
  }
  const created = randomUUID();
  await writeAtomically(path, `${created}\n`);
  return created;
}

async function loadDoc(dataDir: string): Promise<Y.Doc> {
  const path = join(dataDir, libraryFile);
  const doc = new Y.Doc();
  const bytes = await readOptional(path);
  if (bytes === undefined) {
    return doc;
  }
  const update = decodeDeviceFile(bytes);
  if (update === undefined) {
    await rename(path, `${path}.unreadable-${String(Date.now())}`);
    return doc;
  }
  try {
    Y.applyUpdate(doc, update, syncOrigin);
  } catch {
    await rename(path, `${path}.unreadable-${String(Date.now())}`);
    return new Y.Doc();
  }
  return doc;
}

export interface SavedPaperFile {
  readonly sha256: string;
  readonly added: boolean;
  readonly savedAs: number;
}

export class LibraryHost {
  readonly deviceId: string;
  readonly library: Library;
  readonly paperFiles: LocalPaperFiles;
  readonly #fileGuard = new PaperFileGuard();
  readonly #dataDir: string;
  readonly #doc: Y.Doc;
  #mode: SyncMode;
  #sync: LibrarySync | undefined;
  #scheduler: SyncScheduler | undefined;
  #stopListening: (() => void) | undefined;
  #schedule: SyncSchedulerStatus = stoppedSchedule;
  #lastResult: SyncResult | undefined;
  #lastPaperResult: PaperFileSyncResult | undefined;
  #lastArranged: ArrangeReport | undefined;
  #uploading: SyncProgress | null = null;
  #autoSync: boolean;
  readonly #timers: SchedulerTimers | undefined;
  readonly #scheduleOptions: SyncSchedule;
  readonly #syncListeners = new Set<(overview: SyncOverview) => void>();
  readonly #saveDelayMs: number;
  readonly #noteListeners = new Set<(note: string) => void>();
  readonly #changeListeners = new Set<(change: LibraryChange) => void>();
  #saveTimer: ReturnType<typeof setTimeout> | undefined;
  #saving: Promise<void> = Promise.resolve();
  #status: SyncStatus;
  #closed = false;

  private constructor(options: LibraryHostOptions, deviceId: string, doc: Y.Doc) {
    this.deviceId = deviceId;
    this.#dataDir = options.dataDir;
    this.#doc = doc;
    this.library = openLibrary(doc, { now: () => new Date().toISOString(), newId: randomUUID });
    this.paperFiles = new LocalPaperFiles(join(options.dataDir, paperFilesFolder));
    this.#mode = options.mode;
    this.#saveDelayMs = options.saveDelayMs ?? 500;
    this.#autoSync = options.autoSync ?? false;
    this.#timers = options.timers;
    this.#scheduleOptions = options.schedule ?? {};
    this.#status = { mode: "off", state: "never", message: "", deviceId, problem: null, papers: null, uploading: null, foldersWaiting: 0 };
    doc.on("update", this.#onUpdate);
    doc.on("afterTransaction", this.#afterTransaction);
    this.useStore(options.mode, options.store, options.paperStore);
  }

  static async open(options: LibraryHostOptions): Promise<LibraryHost> {
    await mkdir(options.dataDir, { recursive: true });
    const deviceId = await loadDeviceId(options.dataDir);
    const doc = await loadDoc(options.dataDir);
    return new LibraryHost(options, deviceId, doc);
  }

  get status(): SyncStatus {
    return this.#status;
  }

  get overview(): SyncOverview {
    return {
      status: this.#status,
      autoSync: this.#autoSync,
      lastSyncedAt: this.#schedule.lastSuccessAt ?? null,
      nextSyncAt: this.#schedule.nextSyncAt ?? null,
      failuresInARow: this.#schedule.failuresInARow,
    };
  }

  onSyncChanged(listener: (overview: SyncOverview) => void): () => void {
    this.#syncListeners.add(listener);
    return () => {
      this.#syncListeners.delete(listener);
    };
  }

  setAutoSync(on: boolean): SyncOverview {
    this.#autoSync = on;
    if (on && !this.#closed) {
      this.#scheduler?.start();
    } else {
      this.#scheduler?.stop();
    }
    this.#emitSync();
    return this.overview;
  }

  networkBack(): void {
    this.#scheduler?.networkBack();
  }

  owner(): Member {
    const member = ensureMember(this.library, owner);
    if (!member.ok) {
      throw new Error(member.message);
    }
    return member.value;
  }

  get note(): string {
    return this.#doc.getText(noteName).toJSON();
  }

  setNote(next: string): void {
    replaceText(this.#doc.getText(noteName), next);
  }

  onNoteChanged(listener: (note: string) => void): () => void {
    this.#noteListeners.add(listener);
    return () => {
      this.#noteListeners.delete(listener);
    };
  }

  onChange(listener: (change: LibraryChange) => void): () => void {
    this.#changeListeners.add(listener);
    return () => {
      this.#changeListeners.delete(listener);
    };
  }

  useStore(mode: SyncMode, store: RemoteStore | undefined, paperStore?: RemotePaperFiles): void {
    this.#stopSync();
    if (store !== undefined && !this.#closed) {
      const sync = new LibrarySync({ doc: this.#doc, deviceId: this.deviceId, store });
      const papers =
        paperStore === undefined
          ? undefined
          : new PaperFileSync({
              local: this.paperFiles,
              remote: paperStore,
              wanted: () => paperFileHashes(this.library),
              onUploadProgress: (progress) => {
                if (this.#sync === sync) {
                  this.#uploading = progress;
                  this.#refreshStatus();
                }
              },
            });
      const scheduler = new SyncScheduler({
        ...this.#scheduleOptions,
        ...(this.#timers === undefined ? {} : { timers: this.#timers }),
        sync: async () => {
          const result = await sync.sync();
          const paperResult = result.ok && papers !== undefined ? await papers.sync() : undefined;
          this.#uploading = null;
          const arranged = result.ok ? await paperStore?.arrange?.(paperPlaces(this.library), collectionPlaces(this.library)) : undefined;
          if (this.#sync === sync) {
            this.#lastResult = result;
            this.#lastPaperResult = paperResult;
            this.#lastArranged = arranged;
          }
          return result;
        },
      });
      this.#sync = sync;
      this.#scheduler = scheduler;
      this.#stopListening = scheduler.onStatus((schedule) => {
        if (this.#scheduler === scheduler) {
          this.#schedule = schedule;
          this.#refreshStatus();
        }
      });
    }
    this.#mode = this.#sync === undefined ? "off" : mode;
    this.#refreshStatus();
    if (this.#autoSync) {
      this.#scheduler?.start();
    }
  }

  async savePaperFile(content: Uint8Array): Promise<string> {
    return (await this.savePaperFileNoting(content)).sha256;
  }

  async savePaperFileNoting(content: Uint8Array): Promise<SavedPaperFile> {
    const saved = await this.#fileGuard.save(sha256Of(content), async () => {
      const known = await this.paperFiles.has(sha256Of(content));
      const sha256 = await this.paperFiles.write(content);
      return { sha256, known };
    });
    if (!saved.value.known) {
      this.#scheduler?.localChange();
    }
    return { sha256: saved.value.sha256, added: !saved.value.known, savedAs: saved.savedAs };
  }

  removeUnusedPaperFile(sha256: string, savedAs: number): Promise<boolean> {
    return this.#fileGuard.remove(
      sha256,
      savedAs,
      () => listPapers(this.library).some((paper) => paper.sha256 === sha256),
      () => rm(this.paperFiles.pathOf(sha256), { force: true }),
    );
  }

  readPaperFile(sha256: string): Promise<Uint8Array | undefined> {
    return this.paperFiles.read(sha256);
  }

  async syncNow(): Promise<SyncStatus> {
    if (this.#scheduler === undefined || this.#closed) {
      return this.#status;
    }
    const scheduler = this.#scheduler;
    const result = await scheduler.syncNow();
    if (this.#switchedOffDuring(scheduler)) {
      this.#lastResult = result;
      this.#refreshStatus();
    }
    return this.#status;
  }

  async flush(): Promise<void> {
    if (this.#saveTimer !== undefined) {
      clearTimeout(this.#saveTimer);
      this.#saveTimer = undefined;
      this.#queueSave();
    }
    await this.#saving;
  }

  async close(options: { readonly sendUnsyncedEditForMs?: number } = {}): Promise<void> {
    if (this.#closed) {
      return;
    }
    await this.flush();
    await this.#sendUnsyncedEdit(options.sendUnsyncedEditForMs ?? 0);
    this.#closed = true;
    this.#doc.off("update", this.#onUpdate);
    this.#doc.off("afterTransaction", this.#afterTransaction);
    this.#stopSync();
    this.#refreshStatus();
  }

  async #sendUnsyncedEdit(waitMs: number): Promise<void> {
    const sync = this.#sync;
    if (sync === undefined || waitMs <= 0 || !this.#autoSync || !sync.hasLocalChanges) {
      return;
    }
    this.#scheduler?.stop();
    let stopWaiting: () => void = () => undefined;
    const gaveUp = new Promise<void>((resolve) => {
      const handle = setTimeout(resolve, waitMs);
      stopWaiting = () => {
        clearTimeout(handle);
      };
    });
    const sent = sync.sync().then(
      () => undefined,
      () => undefined,
    );
    await Promise.race([sent, gaveUp]);
    stopWaiting();
  }

  #switchedOffDuring(scheduler: SyncScheduler): boolean {
    return this.#scheduler !== scheduler && this.#mode === "off" && !this.#closed;
  }

  #stopSync(): void {
    this.#stopListening?.();
    this.#stopListening = undefined;
    this.#scheduler?.stop();
    this.#scheduler = undefined;
    this.#sync?.dispose();
    this.#sync = undefined;
    this.#schedule = stoppedSchedule;
    this.#lastResult = undefined;
    this.#lastPaperResult = undefined;
    this.#lastArranged = undefined;
    this.#uploading = null;
  }

  #refreshStatus(): void {
    const result = this.#lastResult;
    const state = this.#schedule.syncing ? "syncing" : result === undefined ? "never" : result.ok ? "ok" : "failed";
    const remote = remoteOf(this.#mode);
    const settled = state !== "syncing" && result !== undefined;
    this.#status = {
      mode: this.#mode,
      state,
      message: settled ? describeResult(result, this.#lastPaperResult, this.#lastArranged) : "",
      deviceId: this.deviceId,
      problem: settled && !result.ok ? syncProblemOf(result, remote) : null,
      papers: settled && result.ok ? summarizePapers(this.#lastPaperResult, remote) : null,
      uploading: state === "syncing" ? this.#uploading : null,
      foldersWaiting: this.#lastArranged?.waiting ?? 0,
    };
    this.#emitSync();
  }

  #emitSync(): void {
    const overview = this.overview;
    for (const listener of this.#syncListeners) {
      listener(overview);
    }
  }

  readonly #onUpdate = (_update: Uint8Array, origin: unknown): void => {
    if (origin !== syncOrigin) {
      this.#scheduler?.localChange();
    }
    if (origin === syncOrigin) {
      const note = this.note;
      for (const listener of this.#noteListeners) {
        listener(note);
      }
    }
    if (this.#saveTimer === undefined) {
      this.#saveTimer = setTimeout(() => {
        this.#saveTimer = undefined;
        this.#queueSave();
      }, this.#saveDelayMs);
    }
  };

  readonly #afterTransaction = (transaction: Y.Transaction): void => {
    if (this.#changeListeners.size === 0) {
      return;
    }
    const parts: string[] = [];
    for (const [name, type] of this.#doc.share) {
      if (transaction.changedParentTypes.has(type) || transaction.changed.has(type)) {
        parts.push(name);
      }
    }
    if (parts.length === 0) {
      return;
    }
    const change: LibraryChange = { origin: transaction.origin === syncOrigin ? "sync" : "local", parts: parts.sort() };
    for (const listener of this.#changeListeners) {
      listener(change);
    }
  };

  #queueSave(): void {
    this.#saving = this.#saving
      .then(() => this.#save())
      .catch((error: unknown) => {
        console.error("Failed to save the library", error);
      });
  }

  async #save(): Promise<void> {
    await writeAtomically(join(this.#dataDir, libraryFile), encodeDeviceFile(Y.encodeStateAsUpdate(this.#doc)));
  }
}
