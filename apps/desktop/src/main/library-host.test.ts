import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addAnnotation, addPaper, listAnnotations, listMembers, listPapers } from "@kowhai/core";
import { LocalFolderStore, decodeDeviceFile } from "@kowhai/sync";
import { describe, expect, it, vi } from "vitest";
import type { LibraryChange, SyncOverview } from "../shared/bridge";
import { LibraryHost } from "./library-host";

async function tempDir(label: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `kowhai-host-${label}-`));
}

const quick = { afterEditMs: 5, intervalMs: 40, firstRetryMs: 10, longestRetryMs: 1_000 } as const;

async function autoHost(label: string, folder: string, autoSync: boolean): Promise<LibraryHost> {
  return LibraryHost.open({
    dataDir: await tempDir(label),
    mode: "folder",
    store: new LocalFolderStore(folder),
    saveDelayMs: 5,
    autoSync,
    schedule: quick,
  });
}

describe("LibraryHost", () => {
  it("keeps one device id and the note across restarts", async () => {
    const dataDir = await tempDir("restart");
    const first = await LibraryHost.open({ dataDir, mode: "off", store: undefined, saveDelayMs: 5 });
    first.setNote("first line");
    await first.close();
    const second = await LibraryHost.open({ dataDir, mode: "off", store: undefined, saveDelayMs: 5 });
    expect(second.deviceId).toBe(first.deviceId);
    expect(second.note).toBe("first line");
    expect(second.status).toEqual({ mode: "off", state: "never", message: "", deviceId: first.deviceId });
    await second.close();
  });

  it("saves after the delay without a close", async () => {
    const dataDir = await tempDir("delay");
    const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined, saveDelayMs: 5 });
    host.setNote("saved");
    await new Promise((done) => setTimeout(done, 50));
    await host.flush();
    const reopened = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
    expect(reopened.note).toBe("saved");
    await host.close();
    await reopened.close();
  });

  it("moves an unreadable library file aside and starts empty", async () => {
    const dataDir = await tempDir("broken");
    await writeFile(join(dataDir, "library.kowhai"), "not a library");
    const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
    expect(host.note).toBe("");
    expect((await readdir(dataDir)).some((name) => name.startsWith("library.kowhai.unreadable-"))).toBe(true);
    await host.close();
  });

  it("replaces a bad device id file with a new id", async () => {
    const dataDir = await tempDir("bad-id");
    await writeFile(join(dataDir, "device-id"), "../escape\n");
    const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
    expect(host.deviceId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await readFile(join(dataDir, "device-id"), "utf8")).trim()).toBe(host.deviceId);
    await host.close();
  });

  it("merges two offline edits of the same note through a shared folder", async () => {
    const folder = await tempDir("shared");
    const a = await LibraryHost.open({ dataDir: await tempDir("a"), mode: "folder", store: new LocalFolderStore(folder) });
    const b = await LibraryHost.open({ dataDir: await tempDir("b"), mode: "folder", store: new LocalFolderStore(folder) });
    a.setNote("shared note");
    expect((await a.syncNow()).state).toBe("ok");
    const seenByB: string[] = [];
    b.onNoteChanged((note) => seenByB.push(note));
    await b.syncNow();
    expect(b.note).toBe("shared note");
    expect(seenByB).toEqual(["shared note"]);

    a.setNote("A: shared note");
    b.setNote("shared note :B");
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    expect(a.note).toBe("A: shared note :B");
    expect(b.note).toBe("A: shared note :B");
    expect(b.status).toMatchObject({ mode: "folder", state: "ok" });
    await a.close();
    await b.close();
  });

  it("reports a failed sync and keeps the note", async () => {
    const dataDir = await tempDir("fail");
    const store = new LocalFolderStore(join(dataDir, "device-id", "cannot-be-a-folder"));
    const host = await LibraryHost.open({ dataDir, mode: "folder", store });
    host.setNote("kept");
    const status = await host.syncNow();
    expect(status.state).toBe("failed");
    expect(status.message).not.toBe("");
    expect(host.note).toBe("kept");
    await host.close();
  });

  it("does nothing on sync when sync is off", async () => {
    const host = await LibraryHost.open({ dataDir: await tempDir("off"), mode: "folder", store: undefined });
    expect(await host.syncNow()).toMatchObject({ mode: "off", state: "never" });
    await host.close();
  });

  it("keeps papers and annotations written through core across a restart, in the device file format", async () => {
    const dataDir = await tempDir("model");
    const first = await LibraryHost.open({ dataDir, mode: "off", store: undefined, saveDelayMs: 5 });
    const me = first.owner();
    const paper = addPaper(first.library, me.id, { csl: { type: "article-journal", title: "A reactor twin" }, doi: "10.1000/twin" });
    if (!paper.ok) {
      throw new Error(paper.message);
    }
    addAnnotation(first.library, me.id, { paperId: paper.value.id, kind: "highlight", page: 0, rects: [[1, 2, 3, 4]], color: "#F2B705" });
    await first.close();
    expect(decodeDeviceFile(await readFile(join(dataDir, "library.kowhai")))).toBeDefined();
    const second = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
    expect(listPapers(second.library)).toEqual([paper.value]);
    expect(listAnnotations(second.library, paper.value.id, me.id)).toHaveLength(1);
    expect(second.owner()).toEqual(me);
    await second.close();
  });

  it("two devices of one person share papers and end with one owner", async () => {
    const folder = await tempDir("model-shared");
    const a = await LibraryHost.open({ dataDir: await tempDir("model-a"), mode: "folder", store: new LocalFolderStore(folder) });
    const b = await LibraryHost.open({ dataDir: await tempDir("model-b"), mode: "folder", store: new LocalFolderStore(folder) });
    addPaper(a.library, a.owner().id, { csl: { type: "article", title: "From A" } });
    addPaper(b.library, b.owner().id, { csl: { type: "article", title: "From B" } });
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    expect(listPapers(a.library).map((paper) => paper.csl.title).sort()).toEqual(["From A", "From B"]);
    expect(listPapers(b.library)).toEqual(listPapers(a.library));
    expect(listMembers(a.library)).toHaveLength(1);
    expect(listMembers(b.library)).toEqual(listMembers(a.library));
    await a.close();
    await b.close();
  });

  it("tells listeners which parts of the library a sync brought in", async () => {
    const folder = await tempDir("changes-shared");
    const a = await LibraryHost.open({ dataDir: await tempDir("changes-a"), mode: "folder", store: new LocalFolderStore(folder) });
    const b = await LibraryHost.open({ dataDir: await tempDir("changes-b"), mode: "folder", store: new LocalFolderStore(folder) });
    addPaper(a.library, a.owner().id, { csl: { type: "article", title: "From A" } });
    await a.syncNow();
    const seen: LibraryChange[] = [];
    b.onChange((change) => {
      seen.push(change);
    });
    await b.syncNow();
    expect(seen).toEqual([{ origin: "sync", parts: ["members", "papers"] }]);
    await a.close();
    await b.close();
  });

  describe("background sync", () => {
    it("syncs a local edit soon after it, and the other device picks it up on its own", async () => {
      const folder = await tempDir("auto-shared");
      const a = await autoHost("auto-a", folder, true);
      const b = await autoHost("auto-b", folder, true);
      a.setNote("written on A");
      await vi.waitFor(() => {
        expect(b.note).toBe("written on A");
      });
      expect(a.overview).toMatchObject({ autoSync: true, failuresInARow: 0 });
      expect(a.overview.lastSyncedAt).not.toBeNull();
      await a.close();
      await b.close();
    });

    it("does not sync by itself when automatic sync is off, and starts when it is turned on", async () => {
      const folder = await tempDir("manual-shared");
      const a = await autoHost("manual-a", folder, false);
      a.setNote("not yet");
      await new Promise((done) => setTimeout(done, 80));
      expect(await readdir(folder)).toEqual([]);
      expect(a.overview).toMatchObject({ autoSync: false, nextSyncAt: null, lastSyncedAt: null });
      const turnedOn = a.setAutoSync(true);
      expect(turnedOn.autoSync).toBe(true);
      await vi.waitFor(async () => {
        expect(await readdir(folder)).toHaveLength(1);
      });
      a.setAutoSync(false);
      expect(a.overview).toMatchObject({ autoSync: false, nextSyncAt: null });
      await a.close();
    });

    it("tells listeners when a sync starts and ends", async () => {
      const a = await autoHost("events", await tempDir("events-shared"), false);
      const seen: SyncOverview[] = [];
      a.onSyncChanged((overview) => {
        seen.push(overview);
      });
      await a.syncNow();
      expect(seen.map((overview) => overview.status.state)).toEqual(["syncing", "ok"]);
      expect(seen.at(-1)?.status).toEqual(a.status);
      await a.close();
    });

    it("retries a failed sync later and counts the failures", async () => {
      const dataDir = await tempDir("retry");
      const host = await LibraryHost.open({
        dataDir,
        mode: "folder",
        store: new LocalFolderStore(join(dataDir, "device-id", "cannot-be-a-folder")),
        autoSync: true,
        schedule: quick,
      });
      await vi.waitFor(() => {
        expect(host.overview.failuresInARow).toBeGreaterThanOrEqual(2);
      });
      expect(host.status.state === "failed" || host.status.state === "syncing").toBe(true);
      host.networkBack();
      await host.close();
      expect(host.overview.nextSyncAt).toBeNull();
    });

    it("starts again with the new store after a store change", async () => {
      const first = await tempDir("switch-first");
      const second = await tempDir("switch-second");
      const host = await autoHost("switch", first, true);
      host.setNote("goes to the second folder");
      host.useStore("folder", new LocalFolderStore(second));
      expect(host.overview).toMatchObject({ lastSyncedAt: null, failuresInARow: 0 });
      await vi.waitFor(async () => {
        expect(await readdir(second)).toHaveLength(1);
      });
      host.useStore("off", undefined);
      expect(host.overview).toMatchObject({ status: { mode: "off" }, nextSyncAt: null });
      await host.close();
    });
  });
});
