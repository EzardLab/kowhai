import * as Y from "yjs";
import { decodeDeviceFile, deviceFileName, deviceIdFromFileName, encodeDeviceFile } from "./device-file";
import { RemoteStoreError, type RemoteFile, type RemoteStore } from "./remote-store";

export const syncOrigin = Symbol("kowhai-sync");

export interface SkippedFile {
  readonly name: string;
  readonly reason: "not-a-kowhai-file" | "unreadable-update";
}

export interface SyncReport {
  readonly ok: true;
  readonly storeCalls: number;
  readonly downloaded: readonly string[];
  readonly uploaded: boolean;
  readonly skipped: readonly SkippedFile[];
  readonly uploadBytes: number;
}

export interface SyncFailure {
  readonly ok: false;
  readonly storeCalls: number;
  readonly downloaded: readonly string[];
  readonly message: string;
  readonly status: number | undefined;
  readonly retryable: boolean;
}

export type SyncResult = SyncReport | SyncFailure;

export interface LibrarySyncOptions {
  readonly doc: Y.Doc;
  readonly deviceId: string;
  readonly store: RemoteStore;
}

export class LibrarySync {
  readonly #doc: Y.Doc;
  readonly #store: RemoteStore;
  readonly #ownName: string;
  readonly #seen = new Map<string, string>();
  #ownFileId: string | undefined;
  #dirty = true;
  #queue: Promise<SyncResult> | undefined;

  constructor(options: LibrarySyncOptions) {
    this.#doc = options.doc;
    this.#store = options.store;
    this.#ownName = deviceFileName(options.deviceId);
    this.#doc.on("update", this.#onUpdate);
  }

  get hasLocalChanges(): boolean {
    return this.#dirty;
  }

  sync(): Promise<SyncResult> {
    const previous = this.#queue ?? Promise.resolve(undefined);
    const next = previous.then(() => this.#runOnce());
    this.#queue = next;
    return next;
  }

  dispose(): void {
    this.#doc.off("update", this.#onUpdate);
  }

  readonly #onUpdate = (_update: Uint8Array, origin: unknown): void => {
    if (origin !== syncOrigin) {
      this.#dirty = true;
    }
  };

  async #runOnce(): Promise<SyncResult> {
    let storeCalls = 0;
    const downloaded: string[] = [];
    const skipped: SkippedFile[] = [];
    try {
      const files = await this.#store.list();
      storeCalls += 1;
      const own = files.filter((file) => file.name === this.#ownName).sort(byId);
      const ownFirst = own[0];
      if (ownFirst !== undefined) {
        this.#ownFileId = ownFirst.id;
      } else if (this.#ownFileId !== undefined) {
        const stillThere = await this.#store.get(this.#ownFileId);
        storeCalls += 1;
        if (stillThere === undefined) {
          this.#forgetOwnFile();
        }
      }
      for (const file of files) {
        if (deviceIdFromFileName(file.name) === undefined || this.#seen.get(file.id) === file.version) {
          continue;
        }
        const bytes = await this.#store.read(file.id);
        storeCalls += 1;
        const problem = this.#merge(bytes);
        this.#seen.set(file.id, file.version);
        if (problem === undefined) {
          downloaded.push(file.name);
        } else {
          skipped.push({ name: file.name, reason: problem });
        }
      }
      if (!this.#dirty && this.#ownFileId !== undefined) {
        return { ok: true, storeCalls, downloaded, uploaded: false, skipped, uploadBytes: 0 };
      }
      this.#dirty = false;
      const content = encodeDeviceFile(Y.encodeStateAsUpdate(this.#doc));
      try {
        const written = await this.#write(content);
        storeCalls += 1;
        this.#ownFileId = written.id;
        this.#seen.set(written.id, written.version);
      } catch (error) {
        this.#dirty = true;
        if (error instanceof RemoteStoreError && error.status === 404) {
          this.#forgetOwnFile();
        }
        throw error;
      }
      return { ok: true, storeCalls, downloaded, uploaded: true, skipped, uploadBytes: content.length };
    } catch (error) {
      return failure(error, storeCalls, downloaded);
    }
  }

  #forgetOwnFile(): void {
    if (this.#ownFileId !== undefined) {
      this.#seen.delete(this.#ownFileId);
    }
    this.#ownFileId = undefined;
    this.#dirty = true;
  }

  #write(content: Uint8Array): Promise<RemoteFile> {
    return this.#ownFileId === undefined
      ? this.#store.create(this.#ownName, content)
      : this.#store.update(this.#ownFileId, content);
  }

  #merge(bytes: Uint8Array): SkippedFile["reason"] | undefined {
    const update = decodeDeviceFile(bytes);
    if (update === undefined) {
      return "not-a-kowhai-file";
    }
    try {
      Y.applyUpdate(this.#doc, update, syncOrigin);
      return undefined;
    } catch {
      return "unreadable-update";
    }
  }
}

function byId(a: RemoteFile, b: RemoteFile): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function failure(error: unknown, storeCalls: number, downloaded: readonly string[]): SyncFailure {
  if (error instanceof RemoteStoreError) {
    return { ok: false, storeCalls, downloaded, message: error.message, status: error.status, retryable: error.retryable };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, storeCalls, downloaded, message, status: undefined, retryable: true };
}
