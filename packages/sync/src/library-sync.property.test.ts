import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { GoogleDriveStore } from "./google-drive-store";
import { LibrarySync, syncOrigin } from "./library-sync";
import { FakeDrive } from "./testing";

type Command =
  | { readonly kind: "insert"; readonly device: number; readonly at: number; readonly text: string }
  | { readonly kind: "delete"; readonly device: number; readonly at: number; readonly length: number }
  | { readonly kind: "tag"; readonly device: number; readonly key: string; readonly value: number }
  | { readonly kind: "sync"; readonly device: number }
  | { readonly kind: "syncTogether"; readonly first: number; readonly second: number }
  | { readonly kind: "fail"; readonly count: number; readonly status: number }
  | { readonly kind: "offline"; readonly offline: boolean };

const deviceIndex = fc.nat({ max: 2 });
const fraction = fc.double({ min: 0, max: 1, noNaN: true });

const command: fc.Arbitrary<Command> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("insert"), device: deviceIndex, at: fraction, text: fc.string({ minLength: 1, maxLength: 4 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("delete"), device: deviceIndex, at: fraction, length: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("tag"), device: deviceIndex, key: fc.constantFrom("read", "starred", "rating"), value: fc.nat({ max: 5 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("sync"), device: deviceIndex }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("syncTogether"), first: deviceIndex, second: deviceIndex }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("fail"), count: fc.integer({ min: 1, max: 3 }), status: fc.constantFrom(429, 500, 503) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("offline"), offline: fc.boolean() }) },
);

interface Device {
  readonly doc: Y.Doc;
  readonly sync: LibrarySync;
}

function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) {
    throw new Error("no device");
  }
  return item;
}

function snapshotOf(doc: Y.Doc): { note: string; tags: Record<string, unknown> } {
  return { note: doc.getText("note").toJSON(), tags: doc.getMap("tags").toJSON() };
}

describe("LibrarySync convergence", () => {
  it("brings every device to the same note after any order of edits, syncs and Drive failures", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.nat({ max: 2 }),
        fc.array(command, { maxLength: 30 }),
        async (deviceCount, hideNewFilesForLists, commands) => {
          const drive = new FakeDrive({ hideNewFilesForLists, pageSize: 2 });
          const reference = new Y.Doc();
          const devices: Device[] = Array.from({ length: deviceCount }, (_, index) => {
            const doc = new Y.Doc();
            doc.on("update", (update: Uint8Array, origin: unknown) => {
              if (origin !== syncOrigin) {
                Y.applyUpdate(reference, update);
              }
            });
            const store = new GoogleDriveStore({
              folderName: "Kowhai",
              libraryId: "personal",
              fetch: drive.fetch,
              getAccessToken: () => Promise.resolve(drive.validToken),
            });
            return { doc, sync: new LibrarySync({ doc, deviceId: `device-${String(index)}`, store }) };
          });

          for (const step of commands) {
            switch (step.kind) {
              case "insert": {
                const note = pick(devices, step.device).doc.getText("note");
                note.insert(Math.floor(step.at * note.length), step.text);
                break;
              }
              case "delete": {
                const note = pick(devices, step.device).doc.getText("note");
                const start = Math.floor(step.at * note.length);
                note.delete(start, Math.min(step.length, note.length - start));
                break;
              }
              case "tag":
                pick(devices, step.device).doc.getMap("tags").set(step.key, step.value);
                break;
              case "sync":
                await pick(devices, step.device).sync.sync();
                break;
              case "syncTogether":
                await Promise.all([pick(devices, step.first).sync.sync(), pick(devices, step.second).sync.sync()]);
                break;
              case "fail":
                drive.failNext(step.count, step.status);
                break;
              case "offline":
                drive.setOffline(step.offline);
                break;
            }
          }

          drive.setOffline(false);
          drive.clearFailures();
          const rounds = 2 + 2 * hideNewFilesForLists;
          for (let round = 0; round < rounds; round += 1) {
            for (const device of devices) {
              const result = await device.sync.sync();
              expect(result.ok).toBe(true);
            }
          }

          const expected = snapshotOf(reference);
          for (const device of devices) {
            expect(snapshotOf(device.doc)).toEqual(expected);
            expect(device.sync.hasLocalChanges).toBe(false);
          }
          expect(drive.fileNames().filter((name) => name.startsWith("device-"))).toHaveLength(deviceCount);
        },
      ),
      { numRuns: 1000 },
    );
  }, 120_000);
});
