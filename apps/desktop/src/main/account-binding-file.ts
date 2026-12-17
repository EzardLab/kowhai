import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeAccountBinding, encodeAccountBinding, type DriveAccount } from "@kowhai/sync";

export const accountBindingFileName = "google-account.json";

export class AccountBindingFile {
  readonly #path: string;

  constructor(dataDir: string) {
    this.#path = join(dataDir, accountBindingFileName);
  }

  async load(): Promise<DriveAccount | undefined> {
    let text: string;
    try {
      text = await readFile(this.#path, "utf8");
    } catch (error) {
      if (error instanceof Error && Reflect.get(error, "code") === "ENOENT") {
        return undefined;
      }
      throw error;
    }
    const account = decodeAccountBinding(text);
    if (account === undefined) {
      throw new Error(`The Google account file ${this.#path} is damaged, so Kowhai will not tie this library to another account.`);
    }
    return account;
  }

  async save(account: DriveAccount): Promise<void> {
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    await writeFile(temporary, encodeAccountBinding(account));
    await rename(temporary, this.#path);
  }
}
