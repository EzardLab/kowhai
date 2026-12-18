import fc from "fast-check";
import { expect, it } from "vitest";
import type { CollectionPlace, PaperPlace } from "./drive-folders";
import { GoogleDriveStore } from "./google-drive-store";
import { sha256Of } from "./paper-files";
import { FakeDrive } from "./testing";

const papers = ["li2012", "shih2024", "wang2020"].map((name) => {
  const content = new TextEncoder().encode(`%PDF-1.7\n${name}\n`);
  return { content, place: { paperId: `paper-${name}`, sha256: sha256Of(content), name } satisfies PaperPlace };
});
const places = papers.map((paper) => paper.place);
const paperIds = fc.subarray(places.map((place) => place.paperId));
const folders = fc
  .record({ top: paperIds, child: paperIds, other: paperIds, childUnderOther: fc.boolean(), withOther: fc.boolean(), topName: fc.constantFrom("Top", "熱流") })
  .map(({ top, child, other, childUnderOther, withOther, topName }): CollectionPlace[] => [
    { collectionId: "child", name: "Child", parentId: childUnderOther && withOther ? "other" : "top", paperIds: child },
    { collectionId: "top", name: topName, parentId: undefined, paperIds: top },
    ...(withOther ? [{ collectionId: "other", name: "Other", parentId: undefined, paperIds: other }] : []),
  ]);
const step = fc.oneof(
  fc.record({ kind: fc.constant("arrange" as const), computer: fc.nat({ max: 1 }) }),
  fc.record({ kind: fc.constant("change" as const), folders }),
  fc.record({ kind: fc.constant("fail" as const), status: fc.constantFrom(429, 500, 503) }),
);

function expectedShortcuts(collections: readonly CollectionPlace[]): string[] {
  const pathOf = (id: string): string => {
    const found = collections.find((each) => each.collectionId === id);
    return found === undefined ? "Kowhai/collections" : `${pathOf(found.parentId ?? "")}/${found.name}`;
  };
  return collections
    .flatMap((each) =>
      places
        .filter((place) => each.paperIds.includes(place.paperId))
        .map((place) => `${pathOf(each.collectionId)}/${place.name}.pdf -> Kowhai/papers/${place.name}/${place.name}.pdf`),
    )
    .sort();
}

it("ends with exactly the library's folders as shortcuts, whatever two computers and Drive do", async () => {
  await fc.assert(
    fc.asyncProperty(folders, fc.array(step, { maxLength: 15 }), fc.nat({ max: 2 }), async (first, steps, hideNewFilesForLists) => {
      const drive = new FakeDrive({ hideNewFilesForLists, pageSize: 2 });
      const store = (): GoogleDriveStore =>
        new GoogleDriveStore({ folderName: "Kowhai", libraryId: "default", fetch: drive.fetch, getAccessToken: () => Promise.resolve(drive.validToken) });
      const computers = [store(), store()];
      for (const { place, content } of papers) {
        await computers[0]?.createPaperFile(place.sha256, content);
      }
      let current = first;
      const run = async (each: GoogleDriveStore | undefined): Promise<void> => {
        try {
          await each?.listPaperFiles();
        } catch {
          return;
        }
        await each?.arrange(places, current);
      };
      for (const next of steps) {
        if (next.kind === "arrange") {
          await run(computers[next.computer]);
        } else if (next.kind === "change") {
          current = next.folders;
        } else {
          drive.failNext(1, next.status);
        }
      }
      drive.clearFailures();
      for (let round = 0; round < 4; round += 1) {
        await run(store());
      }
      expect(drive.shortcuts()).toEqual(expectedShortcuts(current));
      expect(drive.paths()).toEqual(places.map((place) => `Kowhai/papers/${place.name}/${place.name}.pdf`).sort());
    }),
    { numRuns: 300 },
  );
});
