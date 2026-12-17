import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { listAnnotations, listClaims, listMembers, listPapers, openLibrary, paperNote, type Library } from "@kowhai/core";
import * as Y from "yjs";
import { parseJsonText } from "../boundaries/parse-text";
import { exportLibrary } from "../export/folder";
import { commitFolder } from "./git-folder";
import { versionIndexSchema, type VersionCounts, type VersionIndex, type VersionInfo, type VersionReason } from "./version-index";

export interface VersionHistoryOptions {
  readonly dir: string;
  readonly now: () => Date;
  readonly newId: () => string;
  readonly keepAuto?: number;
}

export interface SaveOptions {
  readonly reason: VersionReason;
  readonly viewerId: string;
  readonly authorName: string;
  readonly label?: string;
}

export type SaveResult = { readonly saved: true; readonly version: VersionInfo } | { readonly saved: false; readonly latest: VersionInfo };

const magic = new Uint8Array([0x4b, 0x57, 0x56, 0x31]);
const indexFile = "versions.json";
const snapshotsFolder = "snapshots";
const exportFolder = "export";

function emptyIndex(): VersionIndex {
  return { format: "kowhai-versions", formatVersion: 1, versions: [] };
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && Reflect.get(error, "code") === "ENOENT";
}

async function writeAtomically(path: string, bytes: Uint8Array | string): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

function sameVector(left: Uint8Array, right: Uint8Array): boolean {
  const a = Y.decodeStateVector(left);
  const b = Y.decodeStateVector(right);
  return a.size === b.size && [...a].every(([client, clock]) => b.get(client) === clock);
}

export function countLibrary(library: Library, viewerId: string): VersionCounts {
  const papers = listPapers(library);
  let annotations = 0;
  let notes = 0;
  for (const paper of papers) {
    annotations += listAnnotations(library, paper.id, viewerId).length;
    if ((paperNote(library, paper.id)?.length ?? 0) > 0) {
      notes += 1;
    }
  }
  return {
    members: listMembers(library).length,
    papers: papers.length,
    annotations,
    verifiedClaims: listClaims(library).filter((claim) => claim.state === "verified").length,
    notes,
  };
}

export function libraryFromSnapshot(bytes: Uint8Array): Library {
  if (bytes.length < magic.length || !magic.every((value, index) => bytes[index] === value)) {
    throw new Error("Not a Kowhai version snapshot");
  }
  const doc = new Y.Doc();
  Y.applyUpdate(doc, bytes.subarray(magic.length));
  return openLibrary(doc, {
    now: () => {
      throw new Error("A saved version is read-only");
    },
    newId: () => {
      throw new Error("A saved version is read-only");
    },
  });
}

export class VersionHistory {
  readonly #dir: string;
  readonly #now: () => Date;
  readonly #newId: () => string;
  readonly #keepAuto: number;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(options: VersionHistoryOptions) {
    this.#dir = options.dir;
    this.#now = options.now;
    this.#newId = options.newId;
    this.#keepAuto = options.keepAuto ?? 100;
  }

  get exportDir(): string {
    return join(this.#dir, exportFolder);
  }

  async list(): Promise<VersionInfo[]> {
    return [...(await this.#readIndex()).versions].reverse();
  }

  async open(id: string): Promise<Library> {
    const index = await this.#readIndex();
    if (!index.versions.some((version) => version.id === id)) {
      throw new Error(`No version ${id}`);
    }
    return libraryFromSnapshot(new Uint8Array(await readFile(this.#snapshotPath(id))));
  }

  save(doc: Y.Doc, options: SaveOptions): Promise<SaveResult> {
    const run = this.#queue.then(() => this.#save(doc, options));
    this.#queue = run.catch(() => undefined);
    return run;
  }

  async #save(doc: Y.Doc, options: SaveOptions): Promise<SaveResult> {
    const index = await this.#readIndex();
    const vector = Y.encodeStateVector(doc);
    const latest = index.versions.at(-1);
    if (latest !== undefined && options.reason !== "manual" && sameVector(Buffer.from(latest.stateVector, "base64"), vector)) {
      return { saved: false, latest };
    }
    const update = Y.encodeStateAsUpdate(doc);
    const snapshot = new Uint8Array(magic.length + update.length);
    snapshot.set(magic, 0);
    snapshot.set(update, magic.length);
    const library = libraryFromSnapshot(snapshot);
    const created = this.#now();
    const id = this.#newId();
    await mkdir(join(this.#dir, snapshotsFolder), { recursive: true });
    await writeAtomically(this.#snapshotPath(id), snapshot);
    const files = exportLibrary(library, { viewerId: options.viewerId });
    const title = options.label ?? (options.reason === "manual" ? "Saved version" : options.reason === "auto" ? "Automatic version" : "Before going back to an earlier version");
    const commit = await commitFolder({
      dir: this.exportDir,
      files,
      message: `${title}\n\nKowhai version ${id}\n`,
      authorName: options.authorName,
      timestamp: Math.floor(created.getTime() / 1000),
    });
    const version: VersionInfo = {
      id,
      createdAt: created.toISOString(),
      reason: options.reason,
      ...(options.label === undefined ? {} : { label: options.label }),
      stateVector: Buffer.from(vector).toString("base64"),
      ...(commit.oid === undefined ? {} : { commit: commit.oid }),
      counts: countLibrary(library, options.viewerId),
    };
    const versions = [...index.versions, version];
    const pruned = this.#prune(versions);
    await writeAtomically(join(this.#dir, indexFile), `${JSON.stringify({ ...index, versions: pruned.kept }, null, 2)}\n`);
    for (const old of pruned.dropped) {
      await rm(this.#snapshotPath(old.id), { force: true });
    }
    return { saved: true, version };
  }

  #prune(versions: readonly VersionInfo[]): { kept: VersionInfo[]; dropped: VersionInfo[] } {
    const autos = versions.filter((version) => version.reason === "auto");
    const drop = new Set(autos.slice(0, Math.max(0, autos.length - this.#keepAuto)).map((version) => version.id));
    return { kept: versions.filter((version) => !drop.has(version.id)), dropped: versions.filter((version) => drop.has(version.id)) };
  }

  #snapshotPath(id: string): string {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) {
      throw new Error(`Not a version id: ${id}`);
    }
    return join(this.#dir, snapshotsFolder, `${id}.kwv`);
  }

  async #readIndex(): Promise<VersionIndex> {
    let text: string;
    try {
      text = await readFile(join(this.#dir, indexFile), "utf8");
    } catch (error) {
      if (isMissing(error)) {
        return emptyIndex();
      }
      throw error;
    }
    const parsed = parseJsonText(versionIndexSchema, text);
    if (!parsed.ok) {
      throw new Error(`The version list cannot be read: ${parsed.error}`);
    }
    return parsed.value;
  }
}
