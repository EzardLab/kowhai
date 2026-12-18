import { describe, expect, it } from "vitest";
import { arrangeLimit, type CollectionPlace, type PaperPlace } from "./drive-folders";
import { GoogleDriveStore } from "./google-drive-store";
import { sha256Of } from "./paper-files";
import { FakeDrive } from "./testing";

function storeFor(drive: FakeDrive): GoogleDriveStore {
  return new GoogleDriveStore({
    folderName: "Kowhai",
    libraryId: "default",
    fetch: drive.fetch,
    getAccessToken: () => Promise.resolve(drive.validToken),
  });
}

async function upload(store: GoogleDriveStore, name: string): Promise<PaperPlace> {
  const content = new TextEncoder().encode(`%PDF-1.7\n${name}\n`);
  const sha256 = sha256Of(content);
  await store.createPaperFile(sha256, content);
  return { paperId: `paper-${name}`, sha256, name };
}

function folder(collectionId: string, name: string, papers: readonly PaperPlace[], parentId?: string): CollectionPlace {
  return { collectionId, name, parentId, paperIds: papers.map((paper) => paper.paperId) };
}

async function setup() {
  const drive = new FakeDrive();
  const store = storeFor(drive);
  const a = await upload(store, "a2024");
  const b = await upload(store, "b2024");
  return { drive, store, a, b, places: [a, b] };
}

const aPdf = "Kowhai/papers/a2024/a2024.pdf";
const bPdf = "Kowhai/papers/b2024/b2024.pdf";
const tidy = { changed: 0, waiting: 0, problem: undefined };

describe("the library's folders in Drive", () => {
  it("shows each folder with shortcuts, and a paper in every folder it is in", async () => {
    const { drive, store, a, b, places } = await setup();
    const report = await store.arrange(places, [folder("child", "Striping", [a], "top"), folder("top", "熱流", [a, b]), folder("empty", "Empty", [])]);
    expect(report).toEqual({ changed: 8, waiting: 0, problem: undefined });
    expect(drive.shortcuts()).toEqual([
      `Kowhai/collections/熱流/Striping/a2024.pdf -> ${aPdf}`,
      `Kowhai/collections/熱流/a2024.pdf -> ${aPdf}`,
      `Kowhai/collections/熱流/b2024.pdf -> ${bPdf}`,
    ]);
    expect(drive.folderPaths()).toContain("Kowhai/collections/Empty");
    expect(drive.paths()).toEqual([aPdf, bPdf]);
  });

  it("makes no request while the folders stay the same, and one list after a restart", async () => {
    const { drive, store, a, places } = await setup();
    const folders = [folder("top", "Top", [a])];
    await store.arrange(places, folders);
    let before = drive.requests.length;
    expect(await store.arrange(places, folders)).toEqual(tidy);
    expect(drive.requests).toHaveLength(before);
    const restarted = storeFor(drive);
    await restarted.listPaperFiles();
    before = drive.requests.length;
    expect(await restarted.arrange(places, folders)).toEqual(tidy);
    expect(drive.requests).toHaveLength(before + 1);
  });

  it("trashes only the shortcut when a paper leaves a folder or the folder is deleted", async () => {
    const { drive, store, a, b, places } = await setup();
    await store.arrange(places, [folder("one", "One", [a, b]), folder("two", "Two", [a])]);
    await store.arrange(places, [folder("one", "One", [b])]);
    expect(drive.shortcuts()).toEqual([`Kowhai/collections/One/b2024.pdf -> ${bPdf}`]);
    expect(drive.paths()).toEqual([aPdf, bPdf]);
    expect(drive.folderPaths()).toContain("Kowhai/collections/Two");
  });

  it("follows renamed folders, a changed citation key and a swapped parent without making new ones", async () => {
    const { drive, store, a, places } = await setup();
    await store.arrange(places, [folder("top", "Top", []), folder("child", "Child", [a], "top")]);
    const before = drive.requests.length;
    const renamed = places.map((place) => (place === a ? { ...a, name: "a2025" } : place));
    await store.listPaperFiles();
    await store.arrange(renamed, [folder("top", "New top", [], "child"), folder("child", "New child", [a])]);
    expect(drive.shortcuts()).toEqual(["Kowhai/collections/New child/a2025.pdf -> Kowhai/papers/a2025/a2025.pdf"]);
    expect(drive.folderPaths()).toContain("Kowhai/collections/New child/New top");
    expect(drive.requests.slice(before).some((request) => request.method === "POST")).toBe(false);
  });

  it("keeps names and outside places the person chose, and puts back a shortcut moved to another folder", async () => {
    const { drive, store, a, b, places } = await setup();
    const folders = [folder("one", "One", [a, b]), folder("two", "Two", [])];
    await store.arrange(places, folders);
    drive.personMakesFolder("Thesis");
    drive.personMoves("Kowhai/collections/One/a2024.pdf", "Thesis");
    drive.personMoves("Kowhai/collections/One/b2024.pdf", "Kowhai/collections/Two");
    drive.personRenames("Kowhai/collections/One", "Mine");
    const restarted = storeFor(drive);
    await restarted.listPaperFiles();
    await restarted.arrange(places, [folder("one", "Renamed", [a, b]), folder("two", "Two", [])]);
    expect(drive.shortcuts()).toEqual([`Kowhai/collections/Mine/b2024.pdf -> ${bPdf}`, `Thesis/a2024.pdf -> ${aPdf}`]);
  });

  it("keeps a long Chinese folder name, which is too long for a Drive property", async () => {
    const { drive, store, a, places } = await setup();
    const name = "熱".repeat(100);
    expect(await store.arrange(places, [folder("long", name, [a])])).toMatchObject({ waiting: 0, problem: undefined });
    expect(drive.shortcuts()).toEqual([`Kowhai/collections/${name}/a2024.pdf -> ${aPdf}`]);
  });

  it("shares the limit with the PDFs and finishes in later syncs", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const places: PaperPlace[] = [];
    for (let index = 0; index < arrangeLimit - 1; index += 1) {
      places.push(await upload(store, `paper${String(index)}`));
    }
    const folders = [folder("all", "All", places)];
    expect(await store.arrange(places, folders)).toEqual({ changed: arrangeLimit, waiting: arrangeLimit - 1, problem: undefined });
    expect(await store.arrange(places, folders)).toEqual({ changed: arrangeLimit - 1, waiting: 0, problem: undefined });
    expect(drive.shortcuts()).toHaveLength(arrangeLimit - 1);
  });

  it("goes on after a failure without making anything twice", async () => {
    const drive = new FakeDrive({ hideNewFilesForLists: 3 });
    const store = storeFor(drive);
    const a = await upload(store, "a2024");
    await store.arrange([a]);
    const folders = [folder("one", "One", [a])];
    drive.failNextRequestWithMethod("POST", 503);
    const failed = await store.arrange([a], folders);
    expect(failed).toMatchObject({ changed: 0, waiting: 2 });
    expect(failed.problem).toContain("503");
    expect(await store.arrange([a], folders)).toMatchObject({ changed: 2, waiting: 0, problem: undefined });
    await store.arrange([a], [folder("one", "One", [a]), folder("two", "Two", [])]);
    expect(drive.folderCount("collections")).toBe(1);
    expect(drive.folderCount("One")).toBe(1);
    expect(drive.shortcuts()).toHaveLength(1);
  });

  it("does not wait for shortcuts in a folder Drive refused to make", async () => {
    const { drive, store, a, places } = await setup();
    await store.arrange(places, [folder("fine", "Fine", [])]);
    drive.failNextRequestWithMethod("POST", 403, "insufficientFilePermissions");
    const report = await store.arrange(places, [folder("fine", "Fine", []), folder("refused", "Refused", [a])]);
    expect(report).toMatchObject({ changed: 0, waiting: 0 });
    expect(report.problem).toContain("403");
  });
});
