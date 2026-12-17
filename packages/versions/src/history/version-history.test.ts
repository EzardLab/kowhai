import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addMember, addPaper, listPapers, removePaper } from "@kowhai/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkExportFolder } from "../export/check";
import { testLibrary, value } from "../testing/library";
import { folderLog } from "./git-folder";
import { VersionHistory } from "./version-history";

let dir = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kowhai-versions-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function history(keepAuto?: number): VersionHistory {
  let tick = 0;
  let id = 0;
  return new VersionHistory({
    dir,
    now: () => new Date(Date.UTC(2026, 11, 13, 10, 0, tick++)),
    newId: () => `v${String(++id).padStart(3, "0")}`,
    ...(keepAuto === undefined ? {} : { keepAuto }),
  });
}

async function readExport(root: string, paths: readonly string[]): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const path of paths) {
    files.set(path, await readFile(join(root, ...path.split("/")), "utf8"));
  }
  return files;
}

describe("version history", { timeout: 30_000 }, () => {
  it("saves a version, commits its export and opens it later read-only", async () => {
    const library = testLibrary();
    const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
    const paper = value(addPaper(library, ezard.id, { csl: { type: "article", title: "First paper" } }));
    const versions = history();
    const saved = await versions.save(library.doc, { reason: "manual", viewerId: ezard.id, authorName: "Ezard", label: "Before reading week" });
    expect(saved.saved).toBe(true);
    value(removePaper(library, paper.id));
    value(addPaper(library, ezard.id, { csl: { type: "article", title: "Second paper" } }));
    await versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" });

    const list = await history().list();
    expect(list.map((version) => [version.id, version.reason, version.label, version.counts.papers])).toEqual([
      ["v002", "auto", undefined, 1],
      ["v001", "manual", "Before reading week", 1],
    ]);
    const old = await versions.open("v001");
    expect(listPapers(old).map((item) => item.csl.title)).toEqual(["First paper"]);
    expect(() => addPaper(old, ezard.id, { csl: { type: "article", title: "x" } })).toThrow(/read-only/);

    const log = await folderLog(versions.exportDir);
    expect(log.map((entry) => entry.oid)).toEqual(list.map((version) => version.commit));
    expect(log.map((entry) => entry.message.split("\n")[0])).toEqual(["Automatic version", "Before reading week"]);
    const files = await readExport(versions.exportDir, ["kowhai-export.json", "members.json", "library.json", "library.bib", "README.md", "papers/second/metadata.json"]);
    expect(checkExportFolder(files)).toEqual({ ok: true });
    expect(files.get("papers/second/metadata.json")).toContain("Second paper");
  });

  it("skips an automatic version when nothing changed since the last one", async () => {
    const library = testLibrary();
    const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
    const versions = history();
    await versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" });
    const again = await versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" });
    expect(again.saved).toBe(false);
    expect(await versions.list()).toHaveLength(1);
  });

  it("keeps only the newest automatic versions, and every saved one", async () => {
    const library = testLibrary();
    const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
    const versions = history(2);
    await versions.save(library.doc, { reason: "manual", viewerId: ezard.id, authorName: "Ezard" });
    for (let index = 0; index < 4; index += 1) {
      value(addPaper(library, ezard.id, { csl: { type: "article", title: `Paper ${String(index)}` } }));
      await versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" });
    }
    expect((await versions.list()).map((version) => version.id)).toEqual(["v005", "v004", "v001"]);
    await expect(versions.open("v002")).rejects.toThrow(/No version/);
    expect(await folderLog(versions.exportDir)).toHaveLength(5);
  });

  it("saves one version at a time when asked twice at once", async () => {
    const library = testLibrary();
    const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
    const versions = history();
    const results = await Promise.all([
      versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" }),
      versions.save(library.doc, { reason: "auto", viewerId: ezard.id, authorName: "Ezard" }),
    ]);
    expect(results.map((result) => result.saved)).toEqual([true, false]);
  });

  it("reports a version list it cannot read instead of starting over", async () => {
    await writeFile(join(dir, "versions.json"), "{ not json");
    await expect(history().list()).rejects.toThrow(/cannot be read/);
  });
});
