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
  readonly failedFiles: readonly string[];
  readonly message: string;
  readonly status: number | undefined;
  readonly retryable: boolean;
}

export type PaperFileSyncResult = PaperFileSyncReport | PaperFileSyncFailure;

export interface UploadProgress {
  readonly done: number;
  readonly total: number;
}

export interface PaperFileSyncOptions {
  readonly local: LocalPaperFiles;
  readonly remote: RemotePaperFiles;
  readonly wanted: () => Iterable<string>;
  readonly onUploadProgress?: (progress: UploadProgress) => void;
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
  readonly #onUploadProgress: ((progress: UploadProgress) => void) | undefined;
  readonly #uploaded = new Set<string>();
  readonly #damagedRemote = new Set<string>();
  #queue: Promise<PaperFileSyncResult> | undefined;

  constructor(options: PaperFileSyncOptions) {
    this.#local = options.local;
    this.#remote = options.remote;
    this.#wanted = options.wanted;
    this.#onUploadProgress = options.onUploadProgress;
  }

  sync(): Promise<PaperFileSyncResult> {
    const previous = this.#queue ?? Promise.resolve(undefined);
    const next = previous.then(() => this.#runOnce());
    this.#queue = next;
    return next;
  }

  async #upload(
    sha256: string,
    into: {
      readonly missing: string[];
      readonly damaged: DamagedPaperFile[];
      readonly uploaded: string[];
      readonly keepGoing: (sha256: string, step: () => Promise<void>) => Promise<void>;
      readonly countCall: () => void;
    },
  ): Promise<void> {
    const content = await this.#local.read(sha256);
    if (content === undefined) {
      into.missing.push(sha256);
      return;
    }
    if (sha256Of(content) !== sha256) {
      into.damaged.push({ sha256, where: "local" });
      return;
    }
    await into.keepGoing(sha256, async () => {
      into.countCall();
      await this.#remote.createPaperFile(sha256, content);
      this.#uploaded.add(sha256);
      into.uploaded.push(sha256);
    });
  }

  async #runOnce(): Promise<PaperFileSyncResult> {
    let storeCalls = 0;
    const uploaded: string[] = [];
    const downloaded: string[] = [];
    const missing: string[] = [];
    const damaged: DamagedPaperFile[] = [];
    const refused: { readonly sha256: string; readonly error: RemoteStoreError }[] = [];
    const keepGoing = async (sha256: string, step: () => Promise<void>): Promise<void> => {
      try {
        await step();
      } catch (error) {
        if (error instanceof RemoteStoreError && error.status !== undefined && error.status !== 401) {
          refused.push({ sha256, error });
          return;
        }
        throw error;
      }
    };
    try {
      const wanted = [...new Set(this.#wanted())].filter(isSha256).sort();
      if (wanted.length === 0) {
        return { ok: true, storeCalls, uploaded, downloaded, missing, damaged };
      }
      const local = new Set(await this.#local.list());
      const remote = byHash(await this.#remote.listPaperFiles());
      storeCalls += 1;
      const onRemote = (sha256: string): boolean => (remote.get(sha256) ?? []).length > 0 || this.#uploaded.has(sha256);
      const toUpload = wanted.filter((sha256) => local.has(sha256) && !onRemote(sha256)).length;
      let uploadsDone = 0;
      if (toUpload > 0) {
        this.#onUploadProgress?.({ done: 0, total: toUpload });
      }
      for (const sha256 of wanted) {
        const copies = remote.get(sha256) ?? [];
        if (local.has(sha256)) {
          if (onRemote(sha256)) {
            continue;
          }
          await this.#upload(sha256, { missing, damaged, uploaded, keepGoing, countCall: () => (storeCalls += 1) });
          uploadsDone += 1;
          this.#onUploadProgress?.({ done: uploadsDone, total: toUpload });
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
        await keepGoing(sha256, async () => {
          for (const copy of usable) {
            storeCalls += 1;
            const content = await this.#remote.readPaperFile(copy.id);
            if (sha256Of(content) === sha256) {
              await this.#local.write(content);
              downloaded.push(sha256);
              return;
            }
            this.#damagedRemote.add(seenKey(copy));
          }
          damaged.push({ sha256, where: "remote" });
        });
      }
      const firstRefused = refused[0];
      if (firstRefused !== undefined) {
        return {
          ok: false,
          storeCalls,
          uploaded,
          downloaded,
          failedFiles: refused.map((entry) => entry.sha256),
          message: `${String(refused.length)} paper file(s) could not sync. ${firstRefused.error.message}`,
          status: firstRefused.error.status,
          retryable: refused.some((entry) => entry.error.retryable),
        };
      }
      return { ok: true, storeCalls, uploaded, downloaded, missing, damaged };
    } catch (error) {
      return failure(error, storeCalls, uploaded, downloaded, refused.map((entry) => entry.sha256));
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

function failure(
  error: unknown,
  storeCalls: number,
  uploaded: readonly string[],
  downloaded: readonly string[],
  failedFiles: readonly string[],
): PaperFileSyncFailure {
  if (error instanceof RemoteStoreError) {
    return { ok: false, storeCalls, uploaded, downloaded, failedFiles, message: error.message, status: error.status, retryable: error.retryable };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, storeCalls, uploaded, downloaded, failedFiles, message, status: undefined, retryable: true };
}
