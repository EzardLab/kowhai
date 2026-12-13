import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ensureMember, openLibrary, replaceText, type Library, type Member } from "@kowhai/core";
import { LibrarySync, decodeDeviceFile, encodeDeviceFile, isValidDeviceId, syncOrigin, type RemoteStore } from "@kowhai/sync";
import * as Y from "yjs";
import type { LibraryChange, SyncMode, SyncStatus } from "../shared/bridge";

const libraryFile = "library.kowhai";
const deviceIdFile = "device-id";
const noteName = "test-note";
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

export interface LibraryHostOptions {
  readonly dataDir: string;
  readonly mode: SyncMode;
  readonly store: RemoteStore | undefined;
  readonly saveDelayMs?: number;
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
    this.#sync = options.store === undefined ? undefined : new LibrarySync({ doc, deviceId, store: options.store });
    this.#status = { mode: this.#sync === undefined ? "off" : options.mode, state: "never", message: "", deviceId };
    doc.on("update", this.#onUpdate);
    doc.on("afterTransaction", this.#afterTransaction);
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
    this.#sync?.dispose();
    this.#sync = store === undefined || this.#closed ? undefined : new LibrarySync({ doc: this.#doc, deviceId: this.deviceId, store });
    this.#mode = this.#sync === undefined ? "off" : mode;
    this.#status = { mode: this.#mode, state: "never", message: "", deviceId: this.deviceId };
  }

  async syncNow(): Promise<SyncStatus> {
    if (this.#sync === undefined || this.#closed) {
      return this.#status;
    }
    this.#status = { ...this.#status, state: "syncing", message: "" };
    const result = await this.#sync.sync();
    this.#status = result.ok
      ? {
          mode: this.#mode,
          state: "ok",
          message: `Synced. Read ${String(result.downloaded.length)} device file(s), ${result.uploaded ? "uploaded" : "nothing to upload"}, ${String(result.storeCalls)} store call(s).`,
          deviceId: this.deviceId,
        }
      : { mode: this.#mode, state: "failed", message: result.message, deviceId: this.deviceId };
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
    this.#sync?.dispose();
  }

  readonly #onUpdate = (_update: Uint8Array, origin: unknown): void => {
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
