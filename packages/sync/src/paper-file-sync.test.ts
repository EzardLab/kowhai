import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, ensureMember, listPapers, openLibrary, removePaper, type Library, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { GoogleDriveStore } from "./google-drive-store";
import { LibrarySync } from "./library-sync";
import { LocalPaperFiles } from "./local-paper-files";
import { PaperFileSync, paperFileHashes, type PaperFileSyncResult, type PaperFileSyncReport } from "./paper-file-sync";
import { paperFileName, sha256Of, type RemotePaperFiles } from "./paper-files";
import { FakeDrive } from "./testing";

interface Computer {
  readonly library: Library;
  readonly files: LocalPaperFiles;
  readonly store: GoogleDriveStore;
  readonly librarySync: LibrarySync;
  readonly paperSync: PaperFileSync;
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function report(result: PaperFileSyncResult): PaperFileSyncReport {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result;
}

function driveStore(drive: FakeDrive, libraryId = "default", fetcher: typeof fetch = drive.fetch): GoogleDriveStore {
  return new GoogleDriveStore({
    folderName: "Kowhai",
    libraryId,
    fetch: fetcher,
    getAccessToken: () => Promise.resolve(drive.validToken),
  });
}

async function computer(drive: FakeDrive, name: string, remote?: RemotePaperFiles): Promise<Computer> {
  const doc = new Y.Doc();
  let clock = 0;
  let ids = 0;
  const library = openLibrary(doc, {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, clock++)).toISOString(),
    newId: () => `${name}-${String(ids++)}`,
  });
  value(ensureMember(library, { id: "owner", name: "Ezard", color: "#F2B705" }));
  const store = driveStore(drive);
  const files = new LocalPaperFiles(await mkdtemp(join(tmpdir(), `kowhai-papers-${name}-`)));
  return {
    library,
    files,
    store,
    librarySync: new LibrarySync({ doc, deviceId: name, store }),
    paperSync: new PaperFileSync({ local: files, remote: remote ?? store, wanted: () => paperFileHashes(library) }),
  };
}

function pdf(text: string, size = 0): Uint8Array {
  const head = new TextEncoder().encode(`%PDF-1.7\n${text}\n`);
  const bytes = new Uint8Array(Math.max(size, head.length));
  bytes.set(head, 0);
  for (let index = head.length; index < bytes.length; index += 1) {
    bytes[index] = (index * 31) % 256;
  }
  return bytes;
}

async function addPdfPaper(each: Computer, title: string, content: Uint8Array): Promise<string> {
  const sha256 = await each.files.write(content);
  value(addPaper(each.library, "owner", { csl: { type: "article-journal", title }, sha256 }));
  return sha256;
}

async function syncLibraries(...computers: readonly Computer[]): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    for (const each of computers) {
      const result = await each.librarySync.sync();
      if (!result.ok) {
        throw new Error(result.message);
      }
    }
  }
}

describe("syncing paper files through Drive", () => {
  it("uploads a PDF once on one computer and downloads it on the other", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const desktop = await computer(drive, "desktop");
    const content = pdf("attention");
    const sha256 = await addPdfPaper(laptop, "Attention", content);

    const first = report(await laptop.paperSync.sync());
    expect(first.uploaded).toEqual([sha256]);
    expect(drive.paperFileCount()).toBe(1);
    expect(drive.fileNames()).toContain(paperFileName(sha256));

    await syncLibraries(laptop, desktop);
    const pulled = report(await desktop.paperSync.sync());
    expect(pulled.downloaded).toEqual([sha256]);
    expect(await desktop.files.read(sha256)).toEqual(content);

    const quiet = report(await desktop.paperSync.sync());
    expect(quiet).toMatchObject({ storeCalls: 1, uploaded: [], downloaded: [], missing: [], damaged: [] });
    expect(report(await laptop.paperSync.sync()).uploaded).toEqual([]);
    expect(drive.paperFileCount()).toBe(1);
  });

  it("tells how many uploads are done out of how many, as each one finishes", async () => {
    const drive = new FakeDrive();
    const seen: string[] = [];
    const doc = new Y.Doc();
    const library = openLibrary(doc, { now: () => "2026-12-17T00:00:00.000Z", newId: (() => { let id = 0; return () => `p-${String(id++)}`; })() });
    value(ensureMember(library, { id: "owner", name: "Ezard", color: "#F2B705" }));
    const files = new LocalPaperFiles(await mkdtemp(join(tmpdir(), "kowhai-papers-progress-")));
    const sync = new PaperFileSync({
      local: files,
      remote: driveStore(drive),
      wanted: () => paperFileHashes(library),
      onUploadProgress: (progress) => {
        seen.push(`${String(progress.done)}/${String(progress.total)}`);
      },
    });
    for (const title of ["one", "two", "three"]) {
      const sha256 = await files.write(pdf(title));
      value(addPaper(library, "owner", { csl: { type: "article-journal", title }, sha256 }));
    }

    expect(report(await sync.sync()).uploaded).toHaveLength(3);
    expect(seen).toEqual(["0/3", "1/3", "2/3", "3/3"]);

    seen.length = 0;
    report(await sync.sync());
    expect(seen).toEqual([]);
  });

  it("makes no Drive request when no paper has a file", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    value(addPaper(laptop.library, "owner", { csl: { type: "article-journal", title: "No file" } }));
    expect(report(await laptop.paperSync.sync()).storeCalls).toBe(0);
    expect(drive.requests).toHaveLength(0);
  });

  it("keeps a file larger than Drive's 5 MB multipart limit byte for byte", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const desktop = await computer(drive, "desktop");
    const boundaryLike = new TextEncoder().encode("\r\n--kowhai-boundary--\r\n");
    const content = pdf("big", 6 * 1024 * 1024);
    content.set(boundaryLike, 1000);
    const sha256 = await addPdfPaper(laptop, "Big", content);
    report(await laptop.paperSync.sync());
    expect(drive.requests.some((request) => request.method === "PUT" && request.query["uploadType"] === "resumable")).toBe(true);
    await syncLibraries(laptop, desktop);
    report(await desktop.paperSync.sync());
    const copy = await desktop.files.read(sha256);
    expect(copy?.length).toBe(content.length);
    expect(sha256Of(copy ?? new Uint8Array())).toBe(sha256);
  });

  it("reports a paper whose file is on no computer as missing", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const sha256 = sha256Of(pdf("nowhere"));
    value(addPaper(laptop.library, "owner", { csl: { type: "article-journal", title: "Nowhere" }, sha256 }));
    expect(report(await laptop.paperSync.sync()).missing).toEqual([sha256]);
  });

  it("does not save a Drive copy whose bytes do not match its hash, and does not download it again", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const desktop = await computer(drive, "desktop");
    const sha256 = await addPdfPaper(laptop, "Damaged", pdf("damaged"));
    report(await laptop.paperSync.sync());
    drive.replaceContent(paperFileName(sha256), pdf("something else"));
    await syncLibraries(laptop, desktop);
    expect(report(await desktop.paperSync.sync()).damaged).toEqual([{ sha256, where: "remote" }]);
    expect(await desktop.files.has(sha256)).toBe(false);
    const again = report(await desktop.paperSync.sync());
    expect(again.damaged).toEqual([{ sha256, where: "remote" }]);
    expect(again.storeCalls).toBe(1);
  });

  it("does not upload a local file that was changed on disk", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const sha256 = await addPdfPaper(laptop, "Edited", pdf("edited"));
    await writeFile(laptop.files.pathOf(sha256), pdf("edited by another program"));
    expect(report(await laptop.paperSync.sync()).damaged).toEqual([{ sha256, where: "local" }]);
    expect(drive.paperFileCount()).toBe(0);
  });

  it("returns a failed upload as a value and uploads on the next sync", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const sha256 = await addPdfPaper(laptop, "Retry", pdf("retry"));
    drive.failNextRequestWithMethod("PUT", 503);
    const failed = await laptop.paperSync.sync();
    expect(failed).toMatchObject({ ok: false, status: 503, retryable: true, uploaded: [] });
    expect(drive.paperFileCount()).toBe(0);
    expect(report(await laptop.paperSync.sync()).uploaded).toEqual([sha256]);
    expect(drive.paperFileCount()).toBe(1);
  });

  it("keeps going past a file Drive refuses, so one bad file does not hold back the others", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const desktop = await computer(drive, "desktop");
    const fromDesktop = await addPdfPaper(desktop, "From desktop", pdf("desktop"));
    report(await desktop.paperSync.sync());
    const first = await addPdfPaper(laptop, "One", pdf("one"));
    const second = await addPdfPaper(laptop, "Two", pdf("two"));
    await syncLibraries(laptop, desktop);
    drive.failNextRequestWithMethod("POST", 403, '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}');

    const result = await laptop.paperSync.sync();

    expect(result).toMatchObject({ ok: false, status: 403, retryable: false, downloaded: [fromDesktop] });
    if (result.ok) {
      throw new Error("expected a failure");
    }
    expect(result.uploaded).toHaveLength(1);
    expect(result.failedFiles).toHaveLength(1);
    expect([...result.uploaded, ...result.failedFiles].sort()).toEqual([first, second].sort());
    expect(result.message).toMatch(/^1 paper file\(s\) could not sync\. Google Drive answered 403/);
    expect(report(await laptop.paperSync.sync()).uploaded).toEqual(result.failedFiles);
    expect(drive.paperFileCount()).toBe(3);
  });

  it("stops at once when Drive cannot be reached at all", async () => {
    const drive = new FakeDrive();
    let offlineAfterList = false;
    const fetcher: typeof fetch = (input, init) => {
      if (offlineAfterList && (init?.method ?? "GET") !== "GET") {
        return Promise.reject(new TypeError("fetch failed"));
      }
      return drive.fetch(input, init);
    };
    const laptop = await computer(drive, "laptop", driveStore(drive, "default", fetcher));
    await addPdfPaper(laptop, "One", pdf("one"));
    await addPdfPaper(laptop, "Two", pdf("two"));
    offlineAfterList = true;
    const result = await laptop.paperSync.sync();
    expect(result).toMatchObject({ ok: false, status: undefined, retryable: true, uploaded: [], failedFiles: [] });
    expect(drive.requests.filter((request) => request.method === "POST")).toHaveLength(0);
  });

  it("does not upload twice when Drive lists a new file late", async () => {
    const drive = new FakeDrive({ hideNewFilesForLists: 2 });
    const laptop = await computer(drive, "laptop");
    await addPdfPaper(laptop, "Late", pdf("late"));
    report(await laptop.paperSync.sync());
    report(await laptop.paperSync.sync());
    report(await laptop.paperSync.sync());
    expect(drive.paperFileCount()).toBe(1);
  });

  it("runs overlapping syncs one after another", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    await addPdfPaper(laptop, "Twice", pdf("twice"));
    const [one, two] = await Promise.all([laptop.paperSync.sync(), laptop.paperSync.sync()]);
    expect(report(one).uploaded).toHaveLength(1);
    expect(report(two).uploaded).toHaveLength(0);
    expect(drive.paperFileCount()).toBe(1);
  });

  it("does not upload the file of a removed paper", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    const sha256 = await addPdfPaper(laptop, "Removed", pdf("removed"));
    const paper = paperFileHashes(laptop.library);
    expect(paper).toEqual([sha256]);
    for (const each of listPapers(laptop.library)) {
      value(removePaper(laptop.library, each.id));
    }
    expect(report(await laptop.paperSync.sync()).storeCalls).toBe(0);
    expect(drive.paperFileCount()).toBe(0);
    expect(await laptop.files.has(sha256)).toBe(true);
  });

  it("keeps paper files out of the device file list", async () => {
    const drive = new FakeDrive();
    const laptop = await computer(drive, "laptop");
    await addPdfPaper(laptop, "Separate", pdf("separate"));
    report(await laptop.paperSync.sync());
    await syncLibraries(laptop);
    expect((await laptop.store.list()).map((file) => file.name)).toEqual(["device-laptop.kowhai"]);
    expect(drive.folderCount("Kowhai")).toBe(1);
  });

  it("syncs through a shared folder the same way", async () => {
    const drive = new FakeDrive();
    const shared = new LocalPaperFiles(await mkdtemp(join(tmpdir(), "kowhai-shared-papers-")));
    const laptop = await computer(drive, "laptop", shared);
    const desktop = await computer(drive, "desktop", shared);
    const content = pdf("folder");
    const sha256 = await addPdfPaper(laptop, "Folder", content);
    expect(report(await laptop.paperSync.sync()).uploaded).toEqual([sha256]);
    await syncLibraries(laptop, desktop);
    expect(report(await desktop.paperSync.sync()).downloaded).toEqual([sha256]);
    expect(await desktop.files.read(sha256)).toEqual(content);
  });
});

describe("GoogleDriveStore paper files", () => {
  it("keeps paper files of two libraries apart", async () => {
    const drive = new FakeDrive();
    const content = pdf("apart");
    const sha256 = sha256Of(content);
    await driveStore(drive, "one").createPaperFile(sha256, content);
    expect(await driveStore(drive, "two").listPaperFiles()).toEqual([]);
    const listed = await driveStore(drive, "one").listPaperFiles();
    expect(listed.map((file) => file.sha256)).toEqual([sha256]);
    expect(await driveStore(drive, "one").readPaperFile(listed[0]?.id ?? "")).toEqual(content);
  });

  it("skips Drive files without a readable hash", async () => {
    const drive = new FakeDrive();
    drive.putRawFile("stray.pdf", pdf("stray"), { kowhaiPaperFile: "default", kowhaiSha256: "not-a-hash" });
    drive.putRawFile("other.pdf", pdf("other"), { kowhaiPaperFile: "default" });
    expect(await driveStore(drive).listPaperFiles()).toEqual([]);
  });

  it("refuses an upload address on another site", async () => {
    const drive = new FakeDrive();
    const redirecting: typeof fetch = async (input, init) => {
      const response = await drive.fetch(input, init);
      const location = response.headers.get("Location");
      if (location === null) {
        return response;
      }
      const elsewhere = new URL(location);
      elsewhere.host = "uploads.example.com";
      return new Response(null, { status: 200, headers: { Location: elsewhere.href } });
    };
    const content = pdf("elsewhere");
    await expect(driveStore(drive, "default", redirecting).createPaperFile(sha256Of(content), content)).rejects.toThrow(/upload address/);
    expect(drive.requests.some((request) => request.method === "PUT")).toBe(false);
  });

  it("refuses a name that is not a hash", async () => {
    const drive = new FakeDrive();
    await expect(driveStore(drive).createPaperFile("../evil", pdf("evil"))).rejects.toThrow(RangeError);
  });
});

describe("LocalPaperFiles", () => {
  it("names files by hash, writes each once and lists only paper files", async () => {
    const folder = await mkdtemp(join(tmpdir(), "kowhai-local-papers-"));
    const files = new LocalPaperFiles(folder);
    const content = pdf("local");
    const sha256 = await files.write(content);
    expect(sha256).toBe(sha256Of(content));
    expect(await files.write(content)).toBe(sha256);
    await writeFile(join(folder, "notes.txt"), "not a paper");
    await writeFile(join(folder, `.${sha256}.pdf.tmp`), "half written");
    expect(await files.list()).toEqual([sha256]);
    expect(await files.read(sha256)).toEqual(content);
    expect(await files.read(sha256Of(pdf("absent")))).toBeUndefined();
  });

  it("refuses content whose hash does not match the name asked for", async () => {
    const files = new LocalPaperFiles(await mkdtemp(join(tmpdir(), "kowhai-local-papers-")));
    await expect(files.createPaperFile(sha256Of(pdf("a")), pdf("b"))).rejects.toThrow(RangeError);
    expect(await files.list()).toEqual([]);
  });
});
