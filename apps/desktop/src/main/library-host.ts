import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ensureMember, openLibrary, replaceText, type Library, type Member } from "@kowhai/core";
import {
  LibrarySync,
  SyncScheduler,
  decodeDeviceFile,
  encodeDeviceFile,
  isValidDeviceId,
  syncOrigin,
  type RemoteStore,
  type SchedulerTimers,
  type SyncResult,
  type SyncSchedulerStatus,
} from "@kowhai/sync";
import * as Y from "yjs";
import type { LibraryChange, SyncMode, SyncOverview, SyncStatus } from "../shared/bridge";

const libraryFile = "library.kowhai";
const deviceIdFile = "device-id";
const noteName = "test-note";
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

export interface LibraryHostOptions {
  readonly dataDir: string;
  readonly mode: SyncMode;
  readonly store: RemoteStore | undefined;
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

function describeResult(result: SyncResult): string {
  if (!result.ok) {
    return result.message;
  }
  return `Synced. Read ${String(result.downloaded.length)} device file(s), ${result.uploaded ? "uploaded" : "nothing to upload"}, ${String(result.storeCalls)} store call(s).`;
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

async function writeAtomically(path: string, bytes: Uint8Array | string): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, path);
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

export class LibraryHost {
  readonly deviceId: string;
  readonly library: Library;
  readonly #dataDir: string;
  readonly #doc: Y.Doc;
  #mode: SyncMode;
  #sync: LibrarySync | undefined;
  #scheduler: SyncScheduler | undefined;
  #stopListening: (() => void) | undefined;
  #schedule: SyncSchedulerStatus = stoppedSchedule;
  #lastResult: SyncResult | undefined;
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
    this.#mode = options.mode;
    this.#saveDelayMs = options.saveDelayMs ?? 500;
    this.#autoSync = options.autoSync ?? false;
    this.#timers = options.timers;
    this.#scheduleOptions = options.schedule ?? {};
    this.#status = { mode: "off", state: "never", message: "", deviceId };
    doc.on("update", this.#onUpdate);
    doc.on("afterTransaction", this.#afterTransaction);
    this.useStore(options.mode, options.store);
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

  useStore(mode: SyncMode, store: RemoteStore | undefined): void {
    this.#stopSync();
    if (store !== undefined && !this.#closed) {
      const sync = new LibrarySync({ doc: this.#doc, deviceId: this.deviceId, store });
      const scheduler = new SyncScheduler({
        ...this.#scheduleOptions,
        ...(this.#timers === undefined ? {} : { timers: this.#timers }),
        sync: async () => {
          const result = await sync.sync();
          if (this.#sync === sync) {
            this.#lastResult = result;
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

  async close(): Promise<void> {
    if (this.#closed) {
      return;
    }
    await this.flush();
    this.#closed = true;
    this.#doc.off("update", this.#onUpdate);
    this.#doc.off("afterTransaction", this.#afterTransaction);
    this.#stopSync();
    this.#refreshStatus();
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
  }

  #refreshStatus(): void {
    const result = this.#lastResult;
    const state = this.#schedule.syncing ? "syncing" : result === undefined ? "never" : result.ok ? "ok" : "failed";
    this.#status = {
      mode: this.#mode,
      state,
      message: state === "syncing" || result === undefined ? "" : describeResult(result),
      deviceId: this.deviceId,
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
