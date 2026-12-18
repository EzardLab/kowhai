import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addAnnotation, addPaper, listAnnotations, listMembers, listPapers } from "@kowhai/core";
import { GoogleDriveStore, LocalFolderStore, LocalPaperFiles, decodeDeviceFile, sha256Of, type RemotePaperFiles } from "@kowhai/sync";
import { FakeDrive } from "@kowhai/sync/testing";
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
    expect(second.status).toEqual({ mode: "off", state: "never", message: "", deviceId: first.deviceId, problem: null, papers: null, uploading: null, foldersWaiting: 0 });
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

  describe("sending an unsynced edit on close", () => {
    const slow = { afterEditMs: 60_000, intervalMs: 60_000, firstRetryMs: 60_000, longestRetryMs: 60_000 } as const;

    async function slowHost(label: string, store: LocalFolderStore, autoSync: boolean): Promise<LibraryHost> {
      const host = await LibraryHost.open({ dataDir: await tempDir(label), mode: "folder", store, saveDelayMs: 5, autoSync, schedule: slow });
      if (autoSync) {
        await vi.waitFor(() => {
          expect(host.status.state).toBe("ok");
        });
      }
      return host;
    }

    it("sends an edit made just before quitting", async () => {
      const folder = await tempDir("quit-shared");
      const a = await slowHost("quit-a", new LocalFolderStore(folder), true);
      a.setNote("written just before quit");
      await a.close({ sendUnsyncedEditForMs: 2_000 });
      const b = await slowHost("quit-b", new LocalFolderStore(folder), false);
      await b.syncNow();
      expect(b.note).toBe("written just before quit");
      await b.close();
    });

    it("sends nothing when asked not to wait or when automatic sync is off", async () => {
      const folder = await tempDir("quit-none");
      const a = await slowHost("quit-none-a", new LocalFolderStore(folder), true);
      a.setNote("not sent");
      await a.close();
      const off = await slowHost("quit-off", new LocalFolderStore(folder), false);
      off.setNote("not sent either");
      await off.close({ sendUnsyncedEditForMs: 2_000 });
      const b = await slowHost("quit-none-b", new LocalFolderStore(folder), false);
      await b.syncNow();
      expect(b.note).toBe("");
      await b.close();
    });

    it("stops waiting when the store does not answer in time", async () => {
      const store = new LocalFolderStore(await tempDir("quit-hang"));
      const host = await slowHost("quit-hang-a", store, true);
      vi.spyOn(store, "list").mockReturnValue(new Promise(() => undefined));
      host.setNote("waits");
      const started = Date.now();
      await host.close({ sendUnsyncedEditForMs: 100 });
      expect(Date.now() - started).toBeLessThan(2_000);
    });
  });

  it("reports a failed sync and keeps the note", async () => {
    const dataDir = await tempDir("fail");
    const store = new LocalFolderStore(join(dataDir, "device-id", "cannot-be-a-folder"));
    const host = await LibraryHost.open({ dataDir, mode: "folder", store });
    host.setNote("kept");
    const status = await host.syncNow();
    expect(status.state).toBe("failed");
    expect(status.problem).toBe("other");
    expect(status.message).not.toBe("");
    expect(host.note).toBe("kept");
    await host.close();
  });

  it("names the problem when Google Drive cannot be reached or is full", async () => {
    const drive = new FakeDrive();
    const store = new GoogleDriveStore({ folderName: "Kowhai", libraryId: "default", fetch: drive.fetch, getAccessToken: () => Promise.resolve(drive.validToken) });
    const host = await LibraryHost.open({ dataDir: await tempDir("drive-problems"), mode: "drive", store, paperStore: store });
    drive.setOffline(true);
    expect(await host.syncNow()).toMatchObject({ mode: "drive", state: "failed", problem: "offline", papers: null });
    drive.setOffline(false);
    drive.failNext(1, 403, '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}');
    expect(await host.syncNow()).toMatchObject({ state: "failed", problem: "drive-full" });
    expect(await host.syncNow()).toMatchObject({ state: "ok", problem: null, papers: { failed: 0, problem: null } });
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

  describe("paper files", () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\nkowhai paper file\n");

    async function folderHost(label: string, folder: string, paperStore: RemotePaperFiles): Promise<LibraryHost> {
      return LibraryHost.open({ dataDir: await tempDir(label), mode: "folder", store: new LocalFolderStore(folder), paperStore, saveDelayMs: 5 });
    }

    it("keeps a saved PDF in the papers folder and brings it to the other computer after a sync", async () => {
      const folder = await tempDir("paper-shared");
      const papers = new LocalPaperFiles(join(folder, "papers"));
      const a = await folderHost("paper-a", folder, papers);
      const b = await folderHost("paper-b", folder, papers);
      const sha256 = await a.savePaperFile(pdf);
      expect(sha256).toBe(sha256Of(pdf));
      expect(await readFile(join(a.paperFiles.folder, `${sha256}.pdf`))).toEqual(Buffer.from(pdf));
      addPaper(a.library, a.owner().id, { csl: { type: "article-journal", title: "With a file" }, sha256 });
      const synced = await a.syncNow();
      expect(synced).toMatchObject({ state: "ok" });
      expect(synced.message).toContain("Paper files: 1 uploaded, 0 downloaded.");
      expect(synced.papers).toEqual({ uploaded: 1, downloaded: 0, notUploadedYet: 0, damaged: 0, failed: 0, problem: null });
      expect(await b.readPaperFile(sha256)).toBeUndefined();
      const pulled = await b.syncNow();
      expect(pulled.message).toContain("Paper files: 0 uploaded, 1 downloaded.");
      expect(pulled.papers).toMatchObject({ downloaded: 1, problem: null });
      expect(await b.readPaperFile(sha256)).toEqual(pdf);
      expect((await readdir(folder)).filter((name) => name.endsWith(".kowhai"))).toHaveLength(2);
      await a.close();
      await b.close();
    });

    it("counts uploads as they finish and keeps the number of files still waiting for their Drive folder", async () => {
      const folder = await tempDir("paper-progress");
      const local = new LocalPaperFiles(join(folder, "papers"));
      const store: RemotePaperFiles = {
        listPaperFiles: () => local.listPaperFiles(),
        readPaperFile: (file) => local.readPaperFile(file),
        createPaperFile: (sha256, content) => local.createPaperFile(sha256, content),
        arrange: () => Promise.resolve({ changed: 40, waiting: 360, problem: undefined }),
      };
      const host = await folderHost("paper-progress", folder, store);
      for (const text of ["one", "two"]) {
        const sha256 = await host.savePaperFile(new TextEncoder().encode(`%PDF-1.7\n${text}\n`));
        addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: text }, sha256 });
      }
      const seen: string[] = [];
      host.onSyncChanged((overview) => {
        const uploading = overview.status.uploading;
        if (uploading !== null) {
          seen.push(`${String(uploading.done)}/${String(uploading.total)}`);
        }
      });
      const status = await host.syncNow();
      expect(seen).toEqual(["0/2", "1/2", "2/2"]);
      expect(status).toMatchObject({ state: "ok", uploading: null, foldersWaiting: 360 });
      await host.close();
    });

    it("keeps the library sync ok when paper files fail, and says so in the paper summary", async () => {
      const folder = await tempDir("paper-failing");
      const failing: RemotePaperFiles = {
        listPaperFiles: () => Promise.reject(new Error("paper store down")),
        readPaperFile: () => Promise.reject(new Error("unused")),
        createPaperFile: () => Promise.reject(new Error("unused")),
      };
      const host = await folderHost("paper-fail", folder, failing);
      addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "Needs a file" }, sha256: sha256Of(pdf) });
      const status = await host.syncNow();
      expect(status).toMatchObject({ state: "ok", problem: null, papers: { failed: 0, problem: "other" } });
      expect(status.message).toContain("Paper files: paper store down");
      expect(host.overview.failuresInARow).toBe(0);
      expect((await readdir(folder)).filter((name) => name.endsWith(".kowhai"))).toHaveLength(1);
      await host.close();
    });

    it("does not sync paper files without a paper store", async () => {
      const folder = await tempDir("paper-none");
      const host = await LibraryHost.open({ dataDir: await tempDir("paper-none-host"), mode: "folder", store: new LocalFolderStore(folder) });
      addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "Local only" }, sha256: await host.savePaperFile(pdf) });
      const status = await host.syncNow();
      expect(status.state).toBe("ok");
      expect(status.message).not.toContain("Paper files");
      expect(await readdir(folder)).not.toContain("papers");
      await host.close();
    });
  });
});
