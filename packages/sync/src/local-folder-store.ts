import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { RemoteStoreError, type RemoteFile, type RemoteStore } from "./remote-store";

export class LocalFolderStore implements RemoteStore {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  async list(): Promise<readonly RemoteFile[]> {
    await mkdir(this.#folder, { recursive: true });
    const entries = await readdir(this.#folder, { withFileTypes: true });
    const files: RemoteFile[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith(".")) {
        continue;
      }
      const content = await readFile(join(this.#folder, entry.name));
      files.push({ id: entry.name, name: entry.name, version: hash(content) });
    }
    return files;
  }

  async get(id: string): Promise<RemoteFile | undefined> {
    try {
      const content = await readFile(this.#path(id));
      return { id, name: id, version: hash(content) };
    } catch (error) {
      if (error instanceof Error && Reflect.get(error, "code") === "ENOENT") {
        return undefined;
      }
      throw error;
    }
  }

  async read(id: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.#path(id)));
  }

  async create(name: string, content: Uint8Array): Promise<RemoteFile> {
    return this.#write(name, content);
  }

  async update(id: string, content: Uint8Array): Promise<RemoteFile> {
    return this.#write(id, content);
  }

  async #write(name: string, content: Uint8Array): Promise<RemoteFile> {
    const target = this.#path(name);
    await mkdir(this.#folder, { recursive: true });
    const temp = join(this.#folder, `.${name}.${randomUUID()}.tmp`);
    try {
      await writeFile(temp, content);
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
    return { id: name, name, version: hash(content) };
  }

  #path(name: string): string {
    if (name === "" || basename(name) !== name || name.startsWith(".")) {
      throw new RemoteStoreError(`Not a file name in the library folder: ${name}`, { retryable: false });
    }
    return join(this.#folder, name);
  }
}

function hash(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}
