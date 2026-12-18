import { randomUUID } from "node:crypto";
import { link, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const libraryLockFile = "library.lock";

export interface LibraryLock {
  readonly release: () => Promise<void>;
}

export type LibraryLockResult = { readonly ok: true; readonly lock: LibraryLock } | { readonly ok: false; readonly heldBy: number | undefined };

export interface LibraryLockOptions {
  readonly pid: number;
  readonly isAlive: (pid: number) => boolean;
}

export function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && Reflect.get(error, "code") === "EPERM";
  }
}

function errorCode(error: unknown): unknown {
  return error instanceof Error ? Reflect.get(error, "code") : undefined;
}

async function holder(path: string): Promise<number | undefined> {
  try {
    const text = (await readFile(path, "utf8")).trim();
    return /^[1-9][0-9]*$/u.test(text) ? Number(text) : undefined;
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function create(path: string, pid: number): Promise<boolean> {
  const draft = `${path}.${randomUUID()}.tmp`;
  await writeFile(draft, `${pid}\n`, { mode: 0o600 });
  try {
    await link(draft, path);
    return true;
  } catch (error) {
    if (errorCode(error) === "EEXIST") {
      return false;
    }
    throw error;
  } finally {
    await rm(draft, { force: true });
  }
}

function heldLock(path: string, pid: number): LibraryLock {
  return {
    release: async () => {
      if ((await holder(path)) === pid) {
        await rm(path, { force: true });
      }
    },
  };
}

export async function acquireLibraryLock(dataDir: string, options: LibraryLockOptions): Promise<LibraryLockResult> {
  const path = join(dataDir, libraryLockFile);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await create(path, options.pid)) {
      return { ok: true, lock: heldLock(path, options.pid) };
    }
    const pid = await holder(path);
    if (pid !== undefined && pid !== options.pid && options.isAlive(pid)) {
      return { ok: false, heldBy: pid };
    }
    await rm(path, { force: true });
  }
  return { ok: false, heldBy: await holder(path) };
}

export interface WaitOptions extends LibraryLockOptions {
  readonly waitMs: number;
  readonly pollMs: number;
}

export async function waitForLibraryLock(dataDir: string, options: WaitOptions): Promise<LibraryLockResult> {
  const giveUpAt = Date.now() + options.waitMs;
  for (;;) {
    const result = await acquireLibraryLock(dataDir, options);
    if (result.ok || Date.now() >= giveUpAt) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, options.pollMs));
  }
}
