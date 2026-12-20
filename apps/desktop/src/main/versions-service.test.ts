import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, listPapers } from "@kowhai/core";
import { manifestFile } from "@kowhai/versions";
import { describe, expect, it } from "vitest";
import { LibraryHost } from "./library-host";
import { exportFolderName, VersionsService } from "./versions-service";

async function setup(onChanged?: () => void): Promise<{ host: LibraryHost; service: VersionsService }> {
  const host = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-versions-host-")), mode: "off", store: undefined });
  let tick = Date.parse("2026-12-14T00:00:00Z");
  const service = new VersionsService({
    host,
    dir: await mkdtemp(join(tmpdir(), "kowhai-versions-")),
    now: () => new Date((tick += 1000)),
    ...(onChanged === undefined ? {} : { onChanged }),
  });
  return { host, service };
}

function add(host: LibraryHost, title: string): void {
  const added = addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title } });
  if (!added.ok) {
    throw new Error(added.message);
  }
}

describe("versions service", { timeout: 30_000 }, () => {
  it("saves a named version and lists it with its counts", async () => {
    const { host, service } = await setup();
    add(host, "Attention is all you need");
    const saved = await service.save("  before the review  ");
    expect(saved.reason).toBe("manual");
    expect(saved.label).toBe("before the review");
    expect(saved.counts.papers).toBe(1);
    expect((await service.list()).map((version) => version.id)).toEqual([saved.id]);
  });

  it("skips an automatic version when nothing changed", async () => {
    const { host, service } = await setup();
    add(host, "A");
    expect(await service.saveAuto()).toBe(true);
    expect(await service.saveAuto()).toBe(false);
    add(host, "B");
    expect(await service.saveAuto()).toBe(true);
  });

  it("says when an automatic version is saved, so an open versions screen can show it", async () => {
    let changes = 0;
    const { host, service } = await setup(() => {
      changes += 1;
    });
    add(host, "A");
    await service.saveAuto();
    expect(changes).toBe(1);
    await service.saveAuto();
    expect(changes).toBe(1);
  });

  it("restores a version and keeps a backup of the library as it was", async () => {
    const { host, service } = await setup();
    add(host, "A");
    const first = await service.save("one paper");
    add(host, "B");
    const restored = await service.restore(first.id);
    expect(restored.ok).toBe(true);
    if (!restored.ok) {
      return;
    }
    expect(listPapers(host.library).map((paper) => paper.csl.title)).toEqual(["A"]);
    const backup = (await service.list()).find((version) => version.id === restored.backup);
    expect(backup?.reason).toBe("before-restore");
    expect(backup?.counts.papers).toBe(2);
  });

  it("refuses to restore a version that does not exist", async () => {
    const { service } = await setup();
    const restored = await service.restore("missing");
    expect(restored.ok).toBe(false);
  });

  it("exports to a kowhai-library folder and commits only when something changed", async () => {
    const { host, service } = await setup();
    add(host, "A");
    const parent = await mkdtemp(join(tmpdir(), "kowhai-export-"));
    const first = await service.exportTo(parent);
    expect(first).toMatchObject({ ok: true, folder: join(parent, exportFolderName), papers: 1, committed: true });
    expect(await readdir(join(parent, exportFolderName))).toContain(manifestFile);
    const again = await service.exportTo(parent);
    expect(again).toMatchObject({ ok: true, committed: false });
    add(host, "B");
    expect(await service.exportTo(parent)).toMatchObject({ ok: true, papers: 2, committed: true });
  });

  it("refuses a kowhai-library folder that holds other files", async () => {
    const { host, service } = await setup();
    add(host, "A");
    const parent = await mkdtemp(join(tmpdir(), "kowhai-export-"));
    await mkdir(join(parent, exportFolderName));
    await writeFile(join(parent, exportFolderName, "thesis.docx"), "mine");
    const outcome = await service.exportTo(parent);
    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    expect(await readdir(join(parent, exportFolderName))).toEqual(["thesis.docx"]);
  });
});
