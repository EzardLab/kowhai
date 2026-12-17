import { describe, expect, it } from "vitest";
import { arrangeLimit, type PaperPlace } from "./drive-folders";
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

function pdf(text: string): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.7\n${text}\n`);
}

async function upload(store: GoogleDriveStore, name: string): Promise<PaperPlace> {
  const content = pdf(name);
  const sha256 = sha256Of(content);
  await store.createPaperFile(sha256, content);
  return { paperId: `paper-${name}`, sha256, name };
}

async function listAgain(store: GoogleDriveStore): Promise<void> {
  await store.list();
  await store.listPaperFiles();
}

const tidy = { changed: 0, waiting: 0, problem: undefined };

describe("arranging the Kowhai folder in Drive", () => {
  it("puts each PDF in its paper's folder and device files in _sync", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    await store.create("device-a.kowhai", pdf("library"));
    const place = await upload(store, "shih2024digital");
    expect(await store.arrange([place])).toEqual({ changed: 2, waiting: 0, problem: undefined });
    expect(drive.paths()).toEqual(["Kowhai/_sync/device-a.kowhai", "Kowhai/papers/shih2024digital/shih2024digital.pdf"]);
  });

  it("arranges files an earlier version left, without uploading or downloading them, and both stay readable", async () => {
    const drive = new FakeDrive();
    const old = storeFor(drive);
    const device = await old.create("device-a.kowhai", pdf("library"));
    const place = await upload(old, "shih2024digital");
    const store = storeFor(drive);
    await listAgain(store);
    const before = drive.requests.length;
    await store.arrange([place]);
    const made = drive.requests.slice(before);
    expect(made.some((request) => request.path.startsWith("/upload/") || request.query["alt"] === "media")).toBe(false);
    expect((await old.list()).map((file) => file.id)).toEqual([device.id]);
    const listed = await old.listPaperFiles();
    expect(listed.map((file) => file.sha256)).toEqual([place.sha256]);
    expect(await old.readPaperFile(listed[0]?.id ?? "")).toEqual(pdf("shih2024digital"));
  });

  it("makes no request when everything is in place", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    await store.create("device-a.kowhai", pdf("library"));
    const place = await upload(store, "shih2024digital");
    await store.arrange([place]);
    for (const each of [store, storeFor(drive)]) {
      await listAgain(each);
      const before = drive.requests.length;
      expect(await each.arrange([place])).toEqual(tidy);
      expect(drive.requests).toHaveLength(before);
    }
  });

  it("renames the folder and the PDF when the citation key changes", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const place = await upload(store, "shih2024digital");
    await store.arrange([place]);
    await listAgain(store);
    await store.arrange([{ ...place, name: "shih2025twin" }]);
    expect(drive.paths()).toEqual(["Kowhai/papers/shih2025twin/shih2025twin.pdf"]);
    expect(drive.folderPaths()).toEqual(["Kowhai", "Kowhai/papers", "Kowhai/papers/shih2025twin"]);
  });

  it("swaps two papers' names without mixing their files", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const first = await upload(store, "lia");
    const second = await upload(store, "lib");
    await store.arrange([first, second]);
    await listAgain(store);
    await store.arrange([{ ...first, name: "lib" }, { ...second, name: "lia" }]);
    expect(drive.contentOf("lib.pdf")).toEqual(pdf("lia"));
    expect(drive.contentOf("lia.pdf")).toEqual(pdf("lib"));
    expect(drive.paths()).toEqual(["Kowhai/papers/lia/lia.pdf", "Kowhai/papers/lib/lib.pdf"]);
  });

  it("leaves names and places the person chose in Drive", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const renamed = await upload(store, "renamed2024");
    const moved = await upload(store, "moved2024");
    await store.arrange([renamed, moved]);
    drive.personRenames("Kowhai/papers/renamed2024/renamed2024.pdf", "my favourite.pdf");
    drive.personMakesFolder("Thesis");
    drive.personMoves("Kowhai/papers/moved2024/moved2024.pdf", "Thesis");
    await listAgain(store);
    expect(await store.arrange([renamed, moved])).toEqual(tidy);
    await store.arrange([{ ...renamed, name: "renamed2025" }, { ...moved, name: "moved2025" }]);
    expect(drive.paths()).toEqual(["Kowhai/papers/renamed2025/my favourite.pdf", "Thesis/moved2025.pdf"]);
  });

  it("leaves a PDF whose paper is no longer in the library where it is", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const place = await upload(store, "gone2024");
    expect(await store.arrange([])).toEqual(tidy);
    expect(drive.paths()).toEqual([`Kowhai/${place.sha256}.pdf`]);
  });

  it("moves at most a set number of files each time and says how many wait", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const places: PaperPlace[] = [];
    for (let index = 0; index < arrangeLimit + 3; index += 1) {
      places.push(await upload(store, `paper${String(index)}`));
    }
    expect(await store.arrange(places)).toMatchObject({ changed: arrangeLimit, waiting: 3 });
    await listAgain(store);
    expect(await store.arrange(places)).toMatchObject({ changed: 3, waiting: 0 });
    expect(drive.paths().every((path) => path.startsWith("Kowhai/papers/"))).toBe(true);
  });

  it("reports a failure, then finishes next time without a second folder", async () => {
    const drive = new FakeDrive({ hideNewFilesForLists: 3 });
    const store = storeFor(drive);
    const place = await upload(store, "shih2024digital");
    drive.failNextRequestWithMethod("PATCH", 503);
    const failed = await store.arrange([place]);
    expect(failed).toMatchObject({ changed: 0, waiting: 1 });
    expect(failed.problem).toContain("503");
    expect(await store.arrange([place])).toMatchObject({ changed: 1, waiting: 0 });
    expect(drive.folderCount("papers")).toBe(1);
    expect(drive.folderCount("shih2024digital")).toBe(1);
  });

  it("goes on with the other files when Drive refuses one, and does not ask about it again", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const places = [await upload(store, "refused2024"), await upload(store, "fine2024")];
    drive.failNextRequestWithMethod("PATCH", 403, "insufficientFilePermissions");
    const first = await store.arrange(places);
    expect(first).toMatchObject({ changed: 1, waiting: 0 });
    expect(first.problem).toContain("403");
    expect(drive.paths()).toContain("Kowhai/papers/fine2024/fine2024.pdf");
    const before = drive.requests.length;
    expect(await store.arrange(places)).toEqual(tidy);
    expect(drive.requests).toHaveLength(before);
  });

  it("starts over in a new folder when the person deleted Kowhai in Drive", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const device = await store.create("device-a.kowhai", pdf("library"));
    const place = await upload(store, "shih2024digital");
    await store.arrange([place]);
    drive.trash("Kowhai");
    await listAgain(store);
    expect(await store.get(device.id)).toBeUndefined();
    await store.create("device-a.kowhai", pdf("library"));
    await upload(store, "shih2024digital");
    await store.arrange([place]);
    expect(drive.paths()).toEqual(["Kowhai/_sync/device-a.kowhai", "Kowhai/papers/shih2024digital/shih2024digital.pdf"]);
  });
});
