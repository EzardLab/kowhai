import fc from "fast-check";
import { expect, it } from "vitest";
import type { PaperPlace } from "./drive-folders";
import { GoogleDriveStore } from "./google-drive-store";
import { sha256Of } from "./paper-files";
import { FakeDrive } from "./testing";

const names = ["li2012a", "li2012b", "shih2024digital", "shih2025twin"];
const step = fc.oneof(
  fc.record({ kind: fc.constant("arrange" as const), computer: fc.nat({ max: 1 }) }),
  fc.record({ kind: fc.constant("rename" as const), order: fc.shuffledSubarray(names, { minLength: 4, maxLength: 4 }) }),
  fc.record({ kind: fc.constant("fail" as const), status: fc.constantFrom(429, 500, 503) }),
);

it("ends with every PDF readable under its paper's current name, whatever two computers and Drive do", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { maxLength: 20 }), fc.nat({ max: 2 }), async (steps, hideNewFilesForLists) => {
      const drive = new FakeDrive({ hideNewFilesForLists, pageSize: 2 });
      const store = (): GoogleDriveStore =>
        new GoogleDriveStore({ folderName: "Kowhai", libraryId: "default", fetch: drive.fetch, getAccessToken: () => Promise.resolve(drive.validToken) });
      const computers = [store(), store()];
      const contents = names.map((name) => new TextEncoder().encode(`%PDF-1.7\n${name}\n`));
      for (const content of contents) {
        await computers[0]?.createPaperFile(sha256Of(content), content);
      }
      let current = names;
      const places = (): PaperPlace[] =>
        contents.map((content, index) => ({ paperId: `paper-${String(index)}`, sha256: sha256Of(content), name: current[index] ?? "" }));
      const run = async (each: GoogleDriveStore | undefined): Promise<void> => {
        try {
          await each?.listPaperFiles();
        } catch {
          return;
        }
        await each?.arrange(places());
      };
      for (const next of steps) {
        if (next.kind === "arrange") {
          await run(computers[next.computer]);
        } else if (next.kind === "rename") {
          current = next.order;
        } else {
          drive.failNext(1, next.status);
        }
      }
      drive.clearFailures();
      for (let round = 0; round < 4; round += 1) {
        await run(computers[0]);
        await run(computers[1]);
      }
      expect(drive.paths()).toEqual(current.map((name) => `Kowhai/papers/${name}/${name}.pdf`).sort());
      contents.forEach((content, index) => {
        expect(drive.contentOf(`${current[index] ?? ""}.pdf`)).toEqual(content);
      });
    }),
    { numRuns: 500 },
  );
});
