import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { acquireLibraryLock, libraryLockFile, waitForLibraryLock } from "./library-lock";

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "kowhai-lock-"));
}

const alive = (pids: readonly number[]) => (pid: number) => pids.includes(pid);

describe("library lock", () => {
  it("lets exactly one of many processes starting together take it, and leaves no stray files", async () => {
    const dataDir = await tempDir();
    const pids = Array.from({ length: 12 }, (_, index) => 100 + index);
    const results = await Promise.all(pids.map((pid) => acquireLibraryLock(dataDir, { pid, isAlive: alive(pids) })));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await readdir(dataDir)).toEqual([libraryLockFile]);
  });

  it("is taken by the first process and refused to a second while the first runs", async () => {
    const dataDir = await tempDir();
    const first = await acquireLibraryLock(dataDir, { pid: 100, isAlive: alive([100]) });
    expect(first.ok).toBe(true);
    expect((await readFile(join(dataDir, libraryLockFile), "utf8")).trim()).toBe("100");
    const second = await acquireLibraryLock(dataDir, { pid: 200, isAlive: alive([100, 200]) });
    expect(second).toEqual({ ok: false, heldBy: 100 });
  });

  it("clears a lock left by a process that has ended", async () => {
    const dataDir = await tempDir();
    await writeFile(join(dataDir, libraryLockFile), "100\n");
    const taken = await acquireLibraryLock(dataDir, { pid: 200, isAlive: alive([200]) });
    expect(taken.ok).toBe(true);
    expect((await readFile(join(dataDir, libraryLockFile), "utf8")).trim()).toBe("200");
  });

  it("clears a lock file that names no process", async () => {
    const dataDir = await tempDir();
    await writeFile(join(dataDir, libraryLockFile), "not a pid\n");
    expect((await acquireLibraryLock(dataDir, { pid: 200, isAlive: alive([200]) })).ok).toBe(true);
  });

  it("lets the next process in after release, and release leaves another holder's lock alone", async () => {
    const dataDir = await tempDir();
    const first = await acquireLibraryLock(dataDir, { pid: 100, isAlive: alive([100]) });
    if (!first.ok) {
      throw new Error("expected the lock");
    }
    await first.lock.release();
    const second = await acquireLibraryLock(dataDir, { pid: 200, isAlive: alive([200]) });
    expect(second.ok).toBe(true);
    await first.lock.release();
    expect((await readFile(join(dataDir, libraryLockFile), "utf8")).trim()).toBe("200");
  });

  it("waits for a holder that lets go, and gives up on one that does not", async () => {
    const dataDir = await tempDir();
    const held = await acquireLibraryLock(dataDir, { pid: 100, isAlive: alive([100]) });
    if (!held.ok) {
      throw new Error("expected the lock");
    }
    const refused = await waitForLibraryLock(dataDir, { pid: 200, isAlive: alive([100, 200]), waitMs: 60, pollMs: 10 });
    expect(refused).toEqual({ ok: false, heldBy: 100 });
    setTimeout(() => {
      void held.lock.release();
    }, 20);
    const taken = await waitForLibraryLock(dataDir, { pid: 200, isAlive: alive([100, 200]), waitMs: 2_000, pollMs: 10 });
    expect(taken.ok).toBe(true);
  });
});
