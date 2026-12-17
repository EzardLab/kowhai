import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { paperFileName, sha256FromPaperFileName, sha256Of, type RemotePaperFile, type RemotePaperFiles } from "./paper-files";

export class LocalPaperFiles implements RemotePaperFiles {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  get folder(): string {
    return this.#folder;
  }

  pathOf(sha256: string): string {
    return join(this.#folder, paperFileName(sha256));
  }

  async list(): Promise<readonly string[]> {
    await mkdir(this.#folder, { recursive: true });
    const entries = await readdir(this.#folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => sha256FromPaperFileName(entry.name))
      .filter((sha256): sha256 is string => sha256 !== undefined)
      .sort();
  }

  async has(sha256: string): Promise<boolean> {
    try {
      return (await stat(this.pathOf(sha256))).isFile();
    } catch (error) {
      if (isMissing(error)) {
        return false;
      }
      throw error;
    }
  }

  async read(sha256: string): Promise<Uint8Array | undefined> {
    try {
      return new Uint8Array(await readFile(this.pathOf(sha256)));
    } catch (error) {
      if (isMissing(error)) {
        return undefined;
      }
      throw error;
    }
  }

  async write(content: Uint8Array): Promise<string> {
    const sha256 = sha256Of(content);
    if (await this.has(sha256)) {
      return sha256;
    }
    await mkdir(this.#folder, { recursive: true });
    const temp = join(this.#folder, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temp, content);
      await rename(temp, this.pathOf(sha256));
    } catch (error) {
      await rm(temp, { force: true });
      if (await this.has(sha256)) {
        return sha256;
      }
      throw error;
    }
    return sha256;
  }

  async listPaperFiles(): Promise<readonly RemotePaperFile[]> {
    return (await this.list()).map((sha256) => ({ id: sha256, sha256, version: sha256 }));
  }

  async readPaperFile(id: string): Promise<Uint8Array> {
    const content = await this.read(id);
    if (content === undefined) {
      throw new Error(`No paper file ${id} in ${this.#folder}`);
    }
    return content;
  }

  async createPaperFile(sha256: string, content: Uint8Array): Promise<RemotePaperFile> {
    const actual = sha256Of(content);
    if (actual !== sha256) {
      throw new RangeError(`Content hashes to ${actual}, not ${sha256}`);
    }
    await this.write(content);
    return { id: sha256, sha256, version: sha256 };
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && Reflect.get(error, "code") === "ENOENT";
}
