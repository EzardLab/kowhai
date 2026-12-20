import { describe, expect, it } from "vitest";
import { PaperFileGuard } from "./paper-file-guard";

const fileA = "a".repeat(64);

function gate(): { readonly promise: Promise<void>; readonly open: () => void } {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    open = done;
  });
  return { promise, open };
}

function disk(): { readonly files: Set<string>; readonly log: string[] } {
  return { files: new Set<string>(), log: [] };
}

describe("removing a PDF file that an undone step saved", () => {
  it("removes a file nobody uses and nobody saved again", async () => {
    const guard = new PaperFileGuard();
    const { files } = disk();
    const savedAs = (await guard.save(fileA, () => Promise.resolve(files.add(fileA)))).savedAs;
    expect(await guard.remove(fileA, savedAs, () => false, () => Promise.resolve(void files.delete(fileA)))).toBe(true);
    expect(files.has(fileA)).toBe(false);
  });

  it("keeps a file a paper uses when the removal runs", async () => {
    const guard = new PaperFileGuard();
    const { files } = disk();
    files.add(fileA);
    const { savedAs } = await guard.save(fileA, () => Promise.resolve());
    let used = false;
    const removing = guard.remove(fileA, savedAs, () => used, () => Promise.resolve(void files.delete(fileA)));
    used = true;
    expect(await removing).toBe(false);
    expect(files.has(fileA)).toBe(true);
  });

  it("keeps a file that was saved again after the step saved it, even before its paper exists", async () => {
    const guard = new PaperFileGuard();
    const { files } = disk();
    const first = await guard.save(fileA, () => Promise.resolve(files.add(fileA)));
    await guard.save(fileA, () => Promise.resolve(files.add(fileA)));
    expect(await guard.remove(fileA, first.savedAs, () => false, () => Promise.resolve(void files.delete(fileA)))).toBe(false);
    expect(files.has(fileA)).toBe(true);
  });

  it("cancels a removal still waiting when the same file starts saving again", async () => {
    const guard = new PaperFileGuard();
    const { files, log } = disk();
    const first = await guard.save(fileA, () => Promise.resolve(files.add(fileA)));
    const removing = guard.remove(fileA, first.savedAs, () => false, () => {
      log.push("rm");
      files.delete(fileA);
      return Promise.resolve();
    });
    const again = guard.save(fileA, () => {
      log.push("write");
      files.add(fileA);
      return Promise.resolve();
    });
    expect(await removing).toBe(false);
    await again;
    expect(log).toEqual(["write"]);
    expect(files.has(fileA)).toBe(true);
  });

  it("lets a save that starts while the file is being removed write it again afterwards", async () => {
    const guard = new PaperFileGuard();
    const { files, log } = disk();
    const first = await guard.save(fileA, () => Promise.resolve(files.add(fileA)));
    const busy = gate();
    let started: () => void = () => undefined;
    const removalStarted = new Promise<void>((done) => {
      started = done;
    });
    const removing = guard.remove(fileA, first.savedAs, () => false, async () => {
      started();
      log.push("rm");
      await busy.promise;
      files.delete(fileA);
    });
    await removalStarted;
    const again = guard.save(fileA, () => {
      log.push("write");
      files.add(fileA);
      return Promise.resolve();
    });
    busy.open();
    expect(await removing).toBe(true);
    await again;
    expect(log).toEqual(["rm", "write"]);
    expect(files.has(fileA)).toBe(true);
  });

  it("goes on after a failed write or removal", async () => {
    const guard = new PaperFileGuard();
    await expect(guard.save(fileA, () => Promise.reject(new Error("disk full")))).rejects.toThrow("disk full");
    const { savedAs } = await guard.save(fileA, () => Promise.resolve());
    await expect(guard.remove(fileA, savedAs, () => false, () => Promise.reject(new Error("busy")))).rejects.toThrow("busy");
    expect((await guard.save(fileA, () => Promise.resolve(3))).value).toBe(3);
  });
});
