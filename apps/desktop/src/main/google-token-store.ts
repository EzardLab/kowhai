import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface SecretCipher {
  readonly available: () => Promise<boolean>;
  readonly encrypt: (plain: string) => Promise<Buffer>;
  readonly decrypt: (sealed: Buffer) => Promise<{ readonly value: string; readonly shouldReEncrypt: boolean }>;
}

const fileName = "google-sign-in.bin";

export class GoogleTokenStore {
  readonly #path: string;
  readonly #cipher: SecretCipher;

  constructor(dataDir: string, cipher: SecretCipher) {
    this.#path = join(dataDir, fileName);
    this.#cipher = cipher;
  }

  async load(): Promise<string | undefined> {
    if (!(await this.#cipher.available())) {
      return undefined;
    }
    let sealed: Buffer;
    try {
      sealed = await readFile(this.#path);
    } catch {
      return undefined;
    }
    let opened: { readonly value: string; readonly shouldReEncrypt: boolean };
    try {
      opened = await this.#cipher.decrypt(sealed);
    } catch {
      await this.clear();
      return undefined;
    }
    if (opened.value === "") {
      return undefined;
    }
    if (opened.shouldReEncrypt) {
      await this.save(opened.value);
    }
    return opened.value;
  }

  async save(refreshToken: string): Promise<boolean> {
    if (!(await this.#cipher.available())) {
      return false;
    }
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    await writeFile(temporary, await this.#cipher.encrypt(refreshToken), { mode: 0o600 });
    await rename(temporary, this.#path);
    return true;
  }

  async clear(): Promise<void> {
    await rm(this.#path, { force: true });
  }
}
