import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fs from "node:fs";
import git from "isomorphic-git";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commitFolder, folderLog, writeFolder } from "./git-folder";

let dir = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kowhai-git-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function commit(files: Record<string, string>, message: string, timestamp: number): ReturnType<typeof commitFolder> {
  return commitFolder({ dir, files: new Map(Object.entries(files)), message, authorName: "Ezard", timestamp });
}

describe("committing an export folder with isomorphic-git", { timeout: 30_000 }, () => {
  it("makes a repository and a commit, then a second commit with only the change", async () => {
    const first = await commit({ "a.txt": "one\n", "papers/p1/metadata.json": "{}\n" }, "first", 1_700_000_000);
    expect(first.committed).toBe(true);
    const second = await commit({ "a.txt": "two\n" }, "second", 1_700_000_060);
    expect(second.committed).toBe(true);
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("two\n");
    await expect(stat(join(dir, "papers"))).rejects.toThrow();
    const log = await folderLog(dir);
    expect(log.map((entry) => entry.message)).toEqual(["second\n", "first\n"]);
    expect(log[0]?.timestamp).toBe(1_700_000_060);
    const tree = await git.listFiles({ fs, dir, ref: "HEAD" });
    expect(tree).toEqual(["a.txt"]);
  });

  it("does not commit when nothing changed", async () => {
    const first = await commit({ "a.txt": "one\n" }, "first", 1);
    const again = await commit({ "a.txt": "one\n" }, "again", 2);
    expect(again).toEqual({ committed: false, oid: first.committed ? first.oid : "" });
    expect(await folderLog(dir)).toHaveLength(1);
  });

  it("commits an empty library once", async () => {
    expect((await commit({}, "empty", 1)).committed).toBe(true);
    expect((await commit({}, "empty again", 2)).committed).toBe(false);
  });

  it("refuses paths that leave the folder or touch .git", async () => {
    for (const path of ["../x", "/abs", "a/../../x", ".git/config", "a\\b", ""]) {
      await expect(writeFolder(dir, new Map([[path, "x"]]))).rejects.toThrow(/outside the export folder/);
    }
  });
});
