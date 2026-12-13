import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { encodeDeviceFile } from "./device-file";
import { GoogleDriveStore } from "./google-drive-store";
import { LibrarySync, type SyncResult } from "./library-sync";
import { FakeDrive } from "./testing";

interface Device {
  readonly doc: Y.Doc;
  readonly sync: LibrarySync;
  readonly note: Y.Text;
}

function device(drive: FakeDrive, deviceId: string): Device {
  const doc = new Y.Doc();
  const store = new GoogleDriveStore({
    folderName: "Kowhai",
    libraryId: "personal",
    fetch: drive.fetch,
    getAccessToken: () => Promise.resolve(drive.validToken),
  });
  return { doc, sync: new LibrarySync({ doc, deviceId, store }), note: doc.getText("note") };
}

async function ok(result: Promise<SyncResult>): Promise<Extract<SyncResult, { ok: true }>> {
  const value = await result;
  if (!value.ok) {
    throw new Error(`sync failed: ${value.message}`);
  }
  return value;
}

function requestsDuring(drive: FakeDrive, before: number): string[] {
  return drive.requests.slice(before).map((request) => `${request.method} ${request.path}`);
}

describe("LibrarySync", () => {
  it("merges two devices that edited the same note while offline", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "Transformers need attention.");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    expect(desktop.note.toJSON()).toBe("Transformers need attention.");

    drive.setOffline(true);
    laptop.note.insert(0, "[laptop] ");
    desktop.note.insert(desktop.note.length, " [desktop]");
    expect((await laptop.sync.sync()).ok).toBe(false);
    expect((await desktop.sync.sync()).ok).toBe(false);
    drive.setOffline(false);

    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    await ok(laptop.sync.sync());
    expect(laptop.note.toJSON()).toBe("[laptop] Transformers need attention. [desktop]");
    expect(desktop.note.toJSON()).toBe(laptop.note.toJSON());
  });

  it("counts Drive requests for a first sync, a quiet sync and a sync with news", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "hello");

    let before = drive.requests.length;
    const first = await ok(laptop.sync.sync());
    expect(requestsDuring(drive, before)).toEqual([
      "GET /drive/v3/files",
      "GET /drive/v3/files",
      "POST /drive/v3/files",
      "POST /upload/drive/v3/files",
    ]);
    expect(first).toMatchObject({ storeCalls: 2, uploaded: true, downloaded: [] });

    before = drive.requests.length;
    const quiet = await ok(laptop.sync.sync());
    expect(requestsDuring(drive, before)).toEqual(["GET /drive/v3/files"]);
    expect(quiet).toMatchObject({ storeCalls: 1, uploaded: false });

    await ok(desktop.sync.sync());
    desktop.note.insert(5, " world");
    await ok(desktop.sync.sync());

    before = drive.requests.length;
    const news = await ok(laptop.sync.sync());
    expect(requestsDuring(drive, before)).toEqual(["GET /drive/v3/files", "GET /drive/v3/files/file-0003"]);
    expect(news).toMatchObject({ storeCalls: 2, uploaded: false, downloaded: ["device-desktop.kowhai"] });
    expect(laptop.note.toJSON()).toBe("hello world");
  });

  it("writes only its own file and never touches another device's file", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "a");
    desktop.note.insert(0, "b");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    laptop.note.insert(0, "c");
    await ok(laptop.sync.sync());
    const writes = drive.requests.filter((request) => request.path.startsWith("/upload/"));
    expect(writes.map((request) => `${request.method} ${request.path}`)).toEqual([
      "POST /upload/drive/v3/files",
      "POST /upload/drive/v3/files",
      "PATCH /upload/drive/v3/files/file-0002",
    ]);
    expect(drive.fileNames()).toEqual(["Kowhai", "device-desktop.kowhai", "device-laptop.kowhai"]);
  });

  it("uploads a change that only deletes text", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "keep this, drop that");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    laptop.note.delete(9, 11);
    expect((await ok(laptop.sync.sync())).uploaded).toBe(true);
    await ok(desktop.sync.sync());
    expect(desktop.note.toJSON()).toBe("keep this");
  });

  it("keeps a local change after a failed upload and sends it next time", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "first");
    await ok(laptop.sync.sync());
    laptop.note.insert(5, " second");
    drive.failNextRequestWithMethod("PATCH", 503);
    expect(await laptop.sync.sync()).toMatchObject({ ok: false, status: 503, retryable: true });
    expect(laptop.sync.hasLocalChanges).toBe(true);
    expect((await ok(laptop.sync.sync())).uploaded).toBe(true);
    expect(laptop.sync.hasLocalChanges).toBe(false);
    const desktop = device(drive, "desktop");
    await ok(desktop.sync.sync());
    expect(desktop.note.toJSON()).toBe("first second");
  });

  it("does not lose an edit when the upload itself fails", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "one");
    await ok(laptop.sync.sync());
    laptop.note.insert(3, " two");
    const failing = new LibrarySync({
      doc: laptop.doc,
      deviceId: "laptop",
      store: {
        list: () => Promise.resolve([]),
        get: () => Promise.resolve(undefined),
        read: () => Promise.reject(new Error("unused")),
        create: () => Promise.reject(new Error("disk full")),
        update: () => Promise.reject(new Error("disk full")),
      },
    });
    expect(await failing.sync()).toMatchObject({ ok: false, message: "disk full" });
    expect(failing.hasLocalChanges).toBe(true);
    failing.dispose();
    expect((await ok(laptop.sync.sync())).uploaded).toBe(true);
  });

  it("uploads an edit made while an upload was running on the next sync", async () => {
    const drive = new FakeDrive();
    const doc = new Y.Doc();
    const note = doc.getText("note");
    const real = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: drive.fetch,
      getAccessToken: () => Promise.resolve(drive.validToken),
    });
    const sync = new LibrarySync({
      doc,
      deviceId: "laptop",
      store: {
        list: () => real.list(),
        get: (id) => real.get(id),
        read: (id) => real.read(id),
        create: (name, content) => {
          note.insert(note.length, " during");
          return real.create(name, content);
        },
        update: (id, content) => real.update(id, content),
      },
    });
    note.insert(0, "before");
    await ok(sync.sync());
    expect(sync.hasLocalChanges).toBe(true);
    expect((await ok(sync.sync())).uploaded).toBe(true);
    const desktop = device(drive, "desktop");
    await ok(desktop.sync.sync());
    expect(desktop.note.toJSON()).toBe("before during");
  });

  it("runs overlapping sync calls one after another", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "x");
    const results = await Promise.all([laptop.sync.sync(), laptop.sync.sync(), laptop.sync.sync()]);
    expect(results.map((result) => result.ok)).toEqual([true, true, true]);
    expect(drive.fileNames()).toEqual(["Kowhai", "device-laptop.kowhai"]);
  });

  it("skips a damaged file once and keeps syncing the rest", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    drive.putRawFile("device-broken.kowhai", new Uint8Array([1, 2, 3]), { kowhaiLibrary: "personal" });
    drive.putRawFile("device-garbled.kowhai", encodeDeviceFile(new Uint8Array([255, 255, 255, 255])), {
      kowhaiLibrary: "personal",
    });
    drive.putRawFile("notes.txt", new Uint8Array([1]), { kowhaiLibrary: "personal" });
    laptop.note.insert(0, "fine");
    const first = await ok(laptop.sync.sync());
    expect(first.skipped).toEqual([
      { name: "device-broken.kowhai", reason: "not-a-kowhai-file" },
      { name: "device-garbled.kowhai", reason: "unreadable-update" },
    ]);
    expect(first.uploaded).toBe(true);
    const second = await ok(laptop.sync.sync());
    expect(second.skipped).toEqual([]);
    expect(second.storeCalls).toBe(1);
  });

  it("picks up its own earlier file after a reinstall instead of starting over", async () => {
    const drive = new FakeDrive();
    const first = device(drive, "laptop");
    first.note.insert(0, "kept");
    await ok(first.sync.sync());
    first.sync.dispose();
    const reinstalled = device(drive, "laptop");
    reinstalled.note.insert(0, "new ");
    const result = await ok(reinstalled.sync.sync());
    expect(result.downloaded).toEqual(["device-laptop.kowhai"]);
    expect(reinstalled.note.toJSON()).toContain("kept");
    expect(reinstalled.note.toJSON()).toContain("new ");
    expect(drive.fileNames()).toEqual(["Kowhai", "device-laptop.kowhai"]);
  });

  it("converges when Drive lists new files late", async () => {
    const drive = new FakeDrive({ hideNewFilesForLists: 2 });
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "L");
    desktop.note.insert(0, "D");
    for (let round = 0; round < 4; round += 1) {
      await ok(laptop.sync.sync());
      await ok(desktop.sync.sync());
    }
    expect(laptop.note.toJSON()).toBe(desktop.note.toJSON());
    expect(laptop.note.length).toBe(2);
  });

  it("writes its file again when the person deleted it in Drive, and keeps everything", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    const desktop = device(drive, "desktop");
    laptop.note.insert(0, "laptop note");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    drive.trash("device-laptop.kowhai");
    const result = await ok(laptop.sync.sync());
    expect(result.uploaded).toBe(true);
    expect(drive.fileNames()).toEqual(["Kowhai", "device-desktop.kowhai", "device-laptop.kowhai"]);
    const fresh = device(drive, "phone");
    await ok(fresh.sync.sync());
    expect(fresh.note.toJSON()).toBe("laptop note");
  });

  it("makes a new folder and file when the person deleted the Kowhai folder in Drive", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "survives");
    await ok(laptop.sync.sync());
    drive.trash("Kowhai");
    drive.trash("device-laptop.kowhai");
    expect((await ok(laptop.sync.sync())).uploaded).toBe(true);
    expect(drive.fileNames()).toEqual(["Kowhai", "device-laptop.kowhai"]);
    const fresh = device(drive, "phone");
    await ok(fresh.sync.sync());
    expect(fresh.note.toJSON()).toBe("survives");
  });

  it("does not write a second file when Drive only lists its own new file late", async () => {
    const drive = new FakeDrive({ hideNewFilesForLists: 2 });
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "a");
    await ok(laptop.sync.sync());
    await ok(laptop.sync.sync());
    await ok(laptop.sync.sync());
    expect(drive.fileNames()).toEqual(["Kowhai", "device-laptop.kowhai"]);
  });

  it("writes its file again when it disappears between the list and the upload", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    laptop.note.insert(0, "one");
    await ok(laptop.sync.sync());
    laptop.note.insert(3, " two");
    drive.trashOnNextUpload("device-laptop.kowhai");
    expect(await laptop.sync.sync()).toMatchObject({ ok: false, status: 404, retryable: true });
    expect((await ok(laptop.sync.sync())).uploaded).toBe(true);
    const fresh = device(drive, "phone");
    await ok(fresh.sync.sync());
    expect(fresh.note.toJSON()).toBe("one two");
  });

  it("stores a compacted state, not a growing log", async () => {
    const drive = new FakeDrive();
    const laptop = device(drive, "laptop");
    for (let index = 0; index < 200; index += 1) {
      laptop.note.insert(0, "abcdefghij");
      laptop.note.delete(0, 10);
    }
    laptop.note.insert(0, "final");
    const result = await ok(laptop.sync.sync());
    expect(result.uploadBytes).toBeLessThan(200);
  });
});
