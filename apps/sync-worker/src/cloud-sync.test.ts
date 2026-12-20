import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CloudflareStore,
  LibrarySync,
  LocalPaperFiles,
  PaperFileSync,
  RemoteStoreError,
  encodeDeviceFile,
  sha256Of,
  syncOrigin,
  type SyncResult,
} from "@kowhai/sync";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { startLocalCloud, type LocalCloud } from "./local-cloud";

let cloud: LocalCloud;
let libraries = 0;

beforeAll(async () => {
  cloud = await startLocalCloud();
}, 60_000);

afterAll(async () => {
  await cloud.dispose();
});

function newLibraryId(): string {
  libraries += 1;
  return `library-${String(libraries)}`;
}

function storeFor(on: LocalCloud, libraryId: string, token = on.token): CloudflareStore {
  return new CloudflareStore({ baseUrl: on.baseUrl, libraryId, token, fetch: on.fetch });
}

interface Device {
  readonly doc: Y.Doc;
  readonly sync: LibrarySync;
  readonly note: Y.Text;
}

function device(on: LocalCloud, libraryId: string, deviceId: string): Device {
  const doc = new Y.Doc();
  return { doc, sync: new LibrarySync({ doc, deviceId, store: storeFor(on, libraryId) }), note: doc.getText("note") };
}

async function ok(result: Promise<SyncResult>): Promise<Extract<SyncResult, { ok: true }>> {
  const value = await result;
  if (!value.ok) {
    throw new Error(`sync failed: ${value.message}`);
  }
  return value;
}

async function failure(promise: Promise<unknown>): Promise<RemoteStoreError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RemoteStoreError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected a RemoteStoreError");
}

function pdfBytes(seed: number, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let state = seed;
  for (let index = 0; index < size; index += 1) {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    bytes[index] = state % 256;
  }
  bytes.set(new TextEncoder().encode("%PDF-1.7"), 0);
  return bytes;
}

async function paperComputer(on: LocalCloud, libraryId: string, wanted: () => readonly string[]): Promise<{ readonly files: LocalPaperFiles; readonly sync: PaperFileSync }> {
  const files = new LocalPaperFiles(await mkdtemp(join(tmpdir(), "kowhai-cloud-papers-")));
  return { files, sync: new PaperFileSync({ local: files, remote: storeFor(on, libraryId), wanted }) };
}

describe("library sync through the Kowhai cloud", () => {
  it("merges two devices that edited the same note while apart", async () => {
    const libraryId = newLibraryId();
    const laptop = device(cloud, libraryId, "laptop");
    const desktop = device(cloud, libraryId, "desktop");
    laptop.note.insert(0, "Transformers need attention.");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    expect(desktop.note.toJSON()).toBe("Transformers need attention.");

    laptop.note.insert(0, "[laptop] ");
    desktop.note.insert(desktop.note.length, " [desktop]");
    await ok(laptop.sync.sync());
    await ok(desktop.sync.sync());
    await ok(laptop.sync.sync());
    expect(laptop.note.toJSON()).toBe("[laptop] Transformers need attention. [desktop]");
    expect(desktop.note.toJSON()).toBe(laptop.note.toJSON());
  });

  it("makes two requests for a first sync and one for a quiet sync", async () => {
    const libraryId = newLibraryId();
    const laptop = device(cloud, libraryId, "laptop");
    laptop.note.insert(0, "hello");
    const base = `/v1/libraries/${libraryId}/devices`;

    let before = cloud.requests.length;
    await ok(laptop.sync.sync());
    expect(cloud.requests.slice(before)).toEqual([`GET ${base}`, `POST ${base}`]);

    before = cloud.requests.length;
    const quiet = await ok(laptop.sync.sync());
    expect(cloud.requests.slice(before)).toEqual([`GET ${base}`]);
    expect(quiet.uploaded).toBe(false);
  });

  it("keeps two libraries apart", async () => {
    const first = device(cloud, newLibraryId(), "laptop");
    const second = device(cloud, newLibraryId(), "laptop");
    first.note.insert(0, "only in the first library");
    await ok(first.sync.sync());
    await ok(second.sync.sync());
    expect(second.note.toJSON()).toBe("");
  });

  it("stores a device file compressed and reads it back whole", async () => {
    const libraryId = newLibraryId();
    const writer = device(cloud, libraryId, "writer");
    writer.note.insert(0, "Biochar from spent coffee grounds. ".repeat(2_000));
    const plainSize = encodeDeviceFile(Y.encodeStateAsUpdate(writer.doc)).length;
    const upload = await ok(writer.sync.sync());
    expect(upload.uploadBytes).toBe(plainSize);

    const listed = await storeFor(cloud, libraryId).list();
    const stored = await cloud.fetch(new URL(`v1/libraries/${libraryId}/devices/${listed[0]?.id ?? ""}/content`, cloud.baseUrl), {
      headers: { Authorization: `Bearer ${cloud.token}` },
    });
    expect((await stored.arrayBuffer()).byteLength).toBeLessThan(plainSize / 10);

    const reader = device(cloud, libraryId, "reader");
    await ok(reader.sync.sync());
    expect(reader.note.toJSON()).toBe(writer.note.toJSON());
  });

  it("refuses a wrong token", async () => {
    const refused = await failure(storeFor(cloud, newLibraryId(), "not-the-right-token").list());
    expect(refused.status).toBe(401);
    expect(refused.retryable).toBe(false);
  });

  it("brings every device to the same note after any order of edits and syncs", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant("insert" as const), device: fc.nat({ max: 2 }), at: fc.double({ min: 0, max: 1, noNaN: true }), text: fc.string({ minLength: 1, maxLength: 4 }) }),
            fc.record({ kind: fc.constant("delete" as const), device: fc.nat({ max: 2 }), at: fc.double({ min: 0, max: 1, noNaN: true }), length: fc.integer({ min: 1, max: 3 }) }),
            fc.record({ kind: fc.constant("sync" as const), device: fc.nat({ max: 2 }) }),
            fc.record({ kind: fc.constant("syncTogether" as const), first: fc.nat({ max: 2 }), second: fc.nat({ max: 2 }) }),
          ),
          { maxLength: 20 },
        ),
        async (deviceCount, commands) => {
          const libraryId = newLibraryId();
          const reference = new Y.Doc();
          const devices = Array.from({ length: deviceCount }, (_, index) => {
            const made = device(cloud, libraryId, `device-${String(index)}`);
            made.doc.on("update", (update: Uint8Array, origin: unknown) => {
              if (origin !== syncOrigin) {
                Y.applyUpdate(reference, update);
              }
            });
            return made;
          });
          const pick = (index: number): Device => {
            const found = devices[index % devices.length];
            if (found === undefined) {
              throw new Error("no device");
            }
            return found;
          };
          for (const step of commands) {
            if (step.kind === "insert") {
              const note = pick(step.device).note;
              note.insert(Math.floor(step.at * note.length), step.text);
            } else if (step.kind === "delete") {
              const note = pick(step.device).note;
              const start = Math.floor(step.at * note.length);
              note.delete(start, Math.min(step.length, note.length - start));
            } else if (step.kind === "sync") {
              await ok(pick(step.device).sync.sync());
            } else {
              await Promise.all([ok(pick(step.first).sync.sync()), ok(pick(step.second).sync.sync())]);
            }
          }
          for (let round = 0; round < 2; round += 1) {
            for (const each of devices) {
              await ok(each.sync.sync());
            }
          }
          for (const each of devices) {
            expect(each.note.toJSON()).toBe(reference.getText("note").toJSON());
            expect(each.sync.hasLocalChanges).toBe(false);
          }
          expect(await storeFor(cloud, libraryId).list()).toHaveLength(deviceCount);
        },
      ),
      { numRuns: 40 },
    );
  }, 120_000);
});

describe("paper files through the Kowhai cloud", () => {
  it("uploads a PDF on one computer and downloads the same bytes on another", async () => {
    const libraryId = newLibraryId();
    const pdf = pdfBytes(7, 3 * 1024 * 1024);
    const sha256 = sha256Of(pdf);
    const first = await paperComputer(cloud, libraryId, () => [sha256]);
    const second = await paperComputer(cloud, libraryId, () => [sha256]);
    expect(await first.files.write(pdf)).toBe(sha256);

    const uploaded = await first.sync.sync();
    expect(uploaded.ok && uploaded.uploaded).toEqual([sha256]);
    const downloaded = await second.sync.sync();
    expect(downloaded.ok && downloaded.downloaded).toEqual([sha256]);
    expect(await second.files.read(sha256)).toEqual(pdf);

    const again = await first.sync.sync();
    expect(again.ok && again.uploaded).toEqual([]);
  });

  it("refuses a PDF whose bytes do not match its sha256 and stores nothing", async () => {
    const libraryId = newLibraryId();
    const claimed = sha256Of(pdfBytes(1, 1024));
    const refused = await failure(storeFor(cloud, libraryId).createPaperFile(claimed, pdfBytes(2, 1024)));
    expect(refused.status).toBe(400);
    expect(await storeFor(cloud, libraryId).listPaperFiles()).toEqual([]);
  });

  it("does not store a PDF twice", async () => {
    const libraryId = newLibraryId();
    const pdf = pdfBytes(3, 2048);
    const sha256 = sha256Of(pdf);
    const store = storeFor(cloud, libraryId);
    const first = await store.createPaperFile(sha256, pdf);
    const second = await store.createPaperFile(sha256, pdf);
    expect(second).toEqual(first);
    expect(await store.listPaperFiles()).toHaveLength(1);
  });
});

describe("the Kowhai cloud's own limits", () => {
  it("refuses a file once the stored bytes would pass the limit, and says the cloud is full", async () => {
    const small = await startLocalCloud({ maxStoredBytes: 100_000 });
    try {
      const store = storeFor(small, "limited");
      const first = pdfBytes(11, 60_000);
      await store.createPaperFile(sha256Of(first), first);
      const second = pdfBytes(12, 60_000);
      const full = await failure(store.createPaperFile(sha256Of(second), second));
      expect(full.status).toBe(507);
      expect(full.retryable).toBe(false);
      expect(full.message).toMatch(/storageQuotaExceeded/);
      expect(await store.listPaperFiles()).toHaveLength(1);

      const writer = device(small, "limited", "writer");
      writer.note.insert(0, "still fits");
      await ok(writer.sync.sync());
    } finally {
      await small.dispose();
    }
  }, 60_000);

  it("refuses writes past the monthly limit, and still reads", async () => {
    const small = await startLocalCloud({ maxWritesPerMonth: 3 });
    try {
      const writer = device(small, "limited", "writer");
      for (let round = 0; round < 3; round += 1) {
        writer.note.insert(0, `edit ${String(round)} `);
        await ok(writer.sync.sync());
      }
      writer.note.insert(0, "one too many ");
      const refused = await writer.sync.sync();
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.status).toBe(507);
        expect(refused.retryable).toBe(false);
      }
      const reader = device(small, "limited", "reader");
      const read = await reader.sync.sync();
      expect(read.ok).toBe(false);
      expect(read.downloaded).toEqual(["device-writer.kowhai"]);
      expect(reader.note.toJSON()).toBe("edit 2 edit 1 edit 0 ");
    } finally {
      await small.dispose();
    }
  }, 60_000);

  it("refuses a file larger than the cloud accepts", async () => {
    const small = await startLocalCloud({ maxFileBytes: 10_000 });
    try {
      const big = pdfBytes(5, 20_000);
      const refused = await failure(storeFor(small, "limited").createPaperFile(sha256Of(big), big));
      expect(refused.status).toBe(413);
      expect(refused.retryable).toBe(false);
    } finally {
      await small.dispose();
    }
  }, 60_000);
});
