import { mkdtemp, open, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { writeAtomically } from "./write-atomically";

async function existingFile(): Promise<{ readonly folder: string; readonly path: string }> {
  const folder = await mkdtemp(join(tmpdir(), "kowhai-write-"));
  const path = join(folder, "library.kowhai");
  await writeFile(path, "old");
  return { folder, path };
}

function refusal(code: string): Error {
  return Object.assign(new Error(code), { code });
}

it("saves once another program stops reading the file", async () => {
  const { folder, path } = await existingFile();
  const reader = await open(path, "r");
  const saved = writeAtomically(path, "new");
  setTimeout(() => void reader.close(), 150);
  await saved;
  expect(await readFile(path, "utf8")).toBe("new");
  expect(await readdir(folder)).toEqual(["library.kowhai"]);
});

it("tries again when the system refuses to replace the file", async () => {
  const { path } = await existingFile();
  let refusals = 3;
  await writeAtomically(path, "new", {
    replace: async (from, to) => {
      if (refusals > 0) {
        refusals -= 1;
        throw refusal("EPERM");
      }
      await rename(from, to);
    },
  });
  expect(await readFile(path, "utf8")).toBe("new");
});

it("gives up after a while, keeps the old file and leaves nothing behind", async () => {
  const { folder, path } = await existingFile();
  await expect(writeAtomically(path, "new", { giveUpAfterMs: 50, replace: () => Promise.reject(refusal("EBUSY")) })).rejects.toThrow("EBUSY");
  expect(await readFile(path, "utf8")).toBe("old");
  expect(await readdir(folder)).toEqual(["library.kowhai"]);
});

it("does not wait on an error that will not pass", async () => {
  const { path } = await existingFile();
  let tries = 0;
  const replace = (): Promise<void> => {
    tries += 1;
    return Promise.reject(refusal("ENOSPC"));
  };
  await expect(writeAtomically(path, "new", { replace })).rejects.toThrow("ENOSPC");
  expect(tries).toBe(1);
});
