import { listPapers, type Library } from "@kowhai/core";
import type { LocalPaperFiles } from "./local-paper-files";
import { isSha256, sha256Of, type RemotePaperFile, type RemotePaperFiles } from "./paper-files";
import { RemoteStoreError } from "./remote-store";

export interface DamagedPaperFile {
  readonly sha256: string;
  readonly where: "local" | "remote";
}

export interface PaperFileSyncReport {
  readonly ok: true;
  readonly storeCalls: number;
  readonly uploaded: readonly string[];
  readonly downloaded: readonly string[];
  readonly missing: readonly string[];
  readonly damaged: readonly DamagedPaperFile[];
}

export interface PaperFileSyncFailure {
  readonly ok: false;
  readonly storeCalls: number;
  readonly uploaded: readonly string[];
  readonly downloaded: readonly string[];
  readonly message: string;
  readonly status: number | undefined;
  readonly retryable: boolean;
}

export type PaperFileSyncResult = PaperFileSyncReport | PaperFileSyncFailure;

export interface PaperFileSyncOptions {
  readonly local: LocalPaperFiles;
  readonly remote: RemotePaperFiles;
  readonly wanted: () => Iterable<string>;
}

export function paperFileHashes(library: Library): string[] {
  const hashes = new Set<string>();
  for (const paper of listPapers(library)) {
    if (paper.sha256 !== undefined) {
      hashes.add(paper.sha256);
    }
  }
  return [...hashes].sort();
}

export class PaperFileSync {
  readonly #local: LocalPaperFiles;
  readonly #remote: RemotePaperFiles;
  readonly #wanted: () => Iterable<string>;
  readonly #uploaded = new Set<string>();
  readonly #damagedRemote = new Set<string>();
  #queue: Promise<PaperFileSyncResult> | undefined;

  constructor(options: PaperFileSyncOptions) {
    this.#local = options.local;
    this.#remote = options.remote;
    this.#wanted = options.wanted;
  }

  sync(): Promise<PaperFileSyncResult> {
    const previous = this.#queue ?? Promise.resolve(undefined);
    const next = previous.then(() => this.#runOnce());
    this.#queue = next;
    return next;
  }

  async #runOnce(): Promise<PaperFileSyncResult> {
    let storeCalls = 0;
    const uploaded: string[] = [];
    const downloaded: string[] = [];
    const missing: string[] = [];
    const damaged: DamagedPaperFile[] = [];
    try {
      const wanted = [...new Set(this.#wanted())].filter(isSha256).sort();
      if (wanted.length === 0) {
        return { ok: true, storeCalls, uploaded, downloaded, missing, damaged };
      }
      const local = new Set(await this.#local.list());
      const remote = byHash(await this.#remote.listPaperFiles());
      storeCalls += 1;
      for (const sha256 of wanted) {
        const copies = remote.get(sha256) ?? [];
        const onRemote = copies.length > 0 || this.#uploaded.has(sha256);
        if (local.has(sha256)) {
          if (onRemote) {
            continue;
          }
          const content = await this.#local.read(sha256);
          if (content === undefined) {
            missing.push(sha256);
            continue;
          }
          if (sha256Of(content) !== sha256) {
            damaged.push({ sha256, where: "local" });
            continue;
          }
          await this.#remote.createPaperFile(sha256, content);
          storeCalls += 1;
          this.#uploaded.add(sha256);
          uploaded.push(sha256);
          continue;
        }
        const usable = copies.filter((copy) => !this.#damagedRemote.has(seenKey(copy)));
        if (usable.length === 0) {
          if (copies.length > 0) {
            damaged.push({ sha256, where: "remote" });
          } else {
            missing.push(sha256);
          }
          continue;
        }
        let saved = false;
        for (const copy of usable) {
          const content = await this.#remote.readPaperFile(copy.id);
          storeCalls += 1;
          if (sha256Of(content) === sha256) {
            await this.#local.write(content);
            downloaded.push(sha256);
            saved = true;
            break;
          }
          this.#damagedRemote.add(seenKey(copy));
        }
        if (!saved) {
          damaged.push({ sha256, where: "remote" });
        }
      }
      return { ok: true, storeCalls, uploaded, downloaded, missing, damaged };
    } catch (error) {
      return failure(error, storeCalls, uploaded, downloaded);
    }
  }
}

function seenKey(file: RemotePaperFile): string {
  return `${file.id}@${file.version}`;
}

function byHash(files: readonly RemotePaperFile[]): Map<string, RemotePaperFile[]> {
  const found = new Map<string, RemotePaperFile[]>();
  for (const file of [...files].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (!isSha256(file.sha256)) {
      continue;
    }
    found.set(file.sha256, [...(found.get(file.sha256) ?? []), file]);
  }
  return found;
}

function failure(error: unknown, storeCalls: number, uploaded: readonly string[], downloaded: readonly string[]): PaperFileSyncFailure {
  if (error instanceof RemoteStoreError) {
    return { ok: false, storeCalls, uploaded, downloaded, message: error.message, status: error.status, retryable: error.retryable };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, storeCalls, uploaded, downloaded, message, status: undefined, retryable: true };
}
