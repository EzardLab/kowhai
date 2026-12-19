import { describe, expect, it } from "vitest";
import { driveFolderPage, GoogleDriveStore } from "./google-drive-store";
import { RemoteStoreError } from "./remote-store";
import { FakeDrive } from "./testing";

function storeFor(drive: FakeDrive, libraryId = "personal"): GoogleDriveStore {
  return new GoogleDriveStore({
    folderName: "Kowhai",
    libraryId,
    fetch: drive.fetch,
    getAccessToken: () => Promise.resolve(drive.validToken),
  });
}

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

function patterned(length: number, period: number): Uint8Array {
  const content = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    content[index] = index % period;
  }
  return content;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
}

describe("GoogleDriveStore against the fake Drive", () => {
  it("creates one folder, then writes, lists, reads and updates a file", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    expect(await store.list()).toEqual([]);
    const created = await store.create("device-a.kowhai", bytes(1, 2, 3));
    await store.create("device-b.kowhai", bytes(4));
    expect(drive.folderCount("Kowhai")).toBe(1);
    const listed = await store.list();
    expect(listed.map((file) => file.name).sort()).toEqual(["device-a.kowhai", "device-b.kowhai"]);
    expect(await store.read(created.id)).toEqual(bytes(1, 2, 3));
    const updated = await store.update(created.id, bytes(9));
    expect(updated.id).toBe(created.id);
    expect(updated.version).not.toBe(created.version);
    expect(await store.read(created.id)).toEqual(bytes(9));
  });

  it("reuses a folder another device already made", async () => {
    const drive = new FakeDrive();
    await storeFor(drive).create("device-a.kowhai", bytes(1));
    await storeFor(drive).create("device-b.kowhai", bytes(2));
    expect(drive.folderCount("Kowhai")).toBe(1);
  });

  it("gives the page of the folder it syncs to, for the signed-in account", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    await store.create("device-a.kowhai", bytes(1));
    const page = new URL(await store.folderPage("ada+papers@example.com"));
    expect(page.href.startsWith(driveFolderPage)).toBe(true);
    expect(page.searchParams.get("authuser")).toBe("ada+papers@example.com");
    expect(await storeFor(drive).folderPage("")).toBe(`${page.origin}${page.pathname}`);
    expect(drive.folderCount("Kowhai")).toBe(1);
  });

  it("gives the page of a new folder when the person deleted the old one", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const before = await store.folderPage("");
    drive.trash("Kowhai");
    const after = await store.folderPage("");
    expect(after).not.toBe(before);
    expect(await store.folderPage("")).toBe(after);
  });

  it("keeps libraries apart by their id", async () => {
    const drive = new FakeDrive();
    await storeFor(drive, "lib-one").create("device-a.kowhai", bytes(1));
    await storeFor(drive, "lib-two").create("device-a.kowhai", bytes(2));
    const one = await storeFor(drive, "lib-one").list();
    expect(one).toHaveLength(1);
    expect(await storeFor(drive, "lib-one").read(one[0]?.id ?? "")).toEqual(bytes(1));
  });

  it("follows page tokens", async () => {
    const drive = new FakeDrive({ pageSize: 2 });
    const store = storeFor(drive);
    for (const id of ["a", "b", "c", "d", "e"]) {
      await store.create(`device-${id}.kowhai`, bytes(1));
    }
    expect(await store.list()).toHaveLength(5);
    expect(drive.requests.filter((request) => request.query["q"]?.startsWith("appProperties"))).toHaveLength(3);
  });

  it("keeps binary content exactly, including bytes that look like a multipart boundary", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const tricky = new TextEncoder().encode("\r\n--kowhai-x\r\n\r\n--\r\n");
    const created = await store.create("device-a.kowhai", tricky);
    expect(await store.read(created.id)).toEqual(tricky);
  });

  it("writes a library file bigger than Drive's simple upload limit with a resumable upload", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const big = patterned(6 * 1024 * 1024, 251);
    const created = await store.create("device-a.kowhai", big);
    expect(sameBytes(await store.read(created.id), big)).toBe(true);
    const bigger = patterned(7 * 1024 * 1024, 253);
    const updated = await store.update(created.id, bigger);
    expect(updated.id).toBe(created.id);
    expect(updated.version).not.toBe(created.version);
    expect(sameBytes(await store.read(created.id), bigger)).toBe(true);
    expect(drive.fileNames()).toEqual(["Kowhai", "device-a.kowhai"]);
    const uploads = drive.requests.filter((request) => request.path.startsWith("/upload/"));
    expect(uploads.map((request) => `${request.method} ${request.query["uploadType"] ?? ""}`)).toEqual([
      "POST resumable",
      "PUT resumable",
      "PATCH resumable",
      "PUT resumable",
    ]);
  });

  it("keeps small library files to one upload request", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    const created = await store.create("device-a.kowhai", bytes(1, 2));
    await store.update(created.id, bytes(3));
    const uploads = drive.requests.filter((request) => request.path.startsWith("/upload/"));
    expect(uploads.map((request) => request.query["uploadType"])).toEqual(["multipart", "media"]);
  });

  it("refuses simple uploads over 5 MB, as Drive's documentation says", async () => {
    const drive = new FakeDrive();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    const response = await drive.fetch("https://www.googleapis.com/upload/drive/v3/files/x?uploadType=media", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${drive.validToken}` },
      body: big,
    });
    expect(response.status).toBe(413);
  });

  it("asks for a fresh token once after a 401", async () => {
    const drive = new FakeDrive();
    let stale = "old-token";
    const forced: boolean[] = [];
    const store = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: drive.fetch,
      getAccessToken: ({ forceRefresh }) => {
        forced.push(forceRefresh);
        if (forceRefresh) {
          stale = drive.validToken;
        }
        return Promise.resolve(stale);
      },
    });
    expect(await store.list()).toEqual([]);
    expect(forced).toEqual([false, true]);
  });

  it("reports a still-rejected token as a non-retryable error", async () => {
    const drive = new FakeDrive();
    const store = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: drive.fetch,
      getAccessToken: () => Promise.resolve("revoked"),
    });
    const error: unknown = await store.list().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RemoteStoreError);
    expect(error).toMatchObject({ status: 401, retryable: false });
  });

  it("marks server errors, rate limits and lost connections as retryable", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    drive.failNext(1, 503);
    await expect(store.list()).rejects.toMatchObject({ status: 503, retryable: true });
    drive.failNext(1, 429, "rateLimitExceeded");
    await expect(store.list()).rejects.toMatchObject({ status: 429, retryable: true });
    drive.failNext(1, 403, "userRateLimitExceeded");
    await expect(store.list()).rejects.toMatchObject({ status: 403, retryable: true });
    drive.failNext(1, 403, "insufficientPermissions");
    await expect(store.list()).rejects.toMatchObject({ status: 403, retryable: false });
    drive.setOffline(true);
    await expect(store.list()).rejects.toMatchObject({ retryable: true });
    drive.setOffline(false);
    expect(await store.list()).toEqual([]);
  });

  it("tries the folder again after a failed lookup", async () => {
    const drive = new FakeDrive();
    const store = storeFor(drive);
    drive.failNext(1, 500);
    await expect(store.create("device-a.kowhai", bytes(1))).rejects.toBeInstanceOf(RemoteStoreError);
    await store.create("device-a.kowhai", bytes(1));
    expect(drive.folderCount("Kowhai")).toBe(1);
  });

  it("reads the signed-in Google account", async () => {
    const drive = new FakeDrive({ user: { permissionId: "perm-ada", emailAddress: "ada@example.com", displayName: "Ada" } });
    expect(await storeFor(drive).account()).toEqual({ id: "perm-ada", email: "ada@example.com", name: "Ada" });
    expect(drive.requests.at(-1)).toMatchObject({ path: "/drive/v3/about", query: { fields: "user(permissionId,emailAddress,displayName)" } });
  });

  it("reads an account that has no email or name", async () => {
    const drive = new FakeDrive({ user: { permissionId: "perm-x" } });
    expect(await storeFor(drive).account()).toEqual({ id: "perm-x", email: "", name: "" });
  });

  it("asks for a fresh token once when reading the account after a 401", async () => {
    const drive = new FakeDrive();
    let calls = 0;
    const store = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: drive.fetch,
      getAccessToken: ({ forceRefresh }) => {
        calls += 1;
        return Promise.resolve(forceRefresh ? drive.validToken : "stale");
      },
    });
    expect((await store.account()).id).not.toBe("");
    expect(calls).toBe(2);
  });

  it("rejects an account answer without a permission id", async () => {
    const store = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: () => Promise.resolve(new Response(JSON.stringify({ user: { emailAddress: "a@b.c" } }), { status: 200 })),
      getAccessToken: () => Promise.resolve("t"),
    });
    await expect(store.account()).rejects.toMatchObject({ retryable: false });
  });

  it("rejects an answer that is not the expected shape", async () => {
    const store = new GoogleDriveStore({
      folderName: "Kowhai",
      libraryId: "personal",
      fetch: () => Promise.resolve(new Response(JSON.stringify({ items: [] }), { status: 200 })),
      getAccessToken: () => Promise.resolve("t"),
    });
    await expect(store.list()).rejects.toMatchObject({ retryable: false });
  });

  it("refuses folder names and library ids that would break the query", () => {
    const make = (folderName: string, libraryId: string): GoogleDriveStore =>
      new GoogleDriveStore({ folderName, libraryId, getAccessToken: () => Promise.resolve("t") });
    expect(() => make("Bob's", "personal")).toThrow(RangeError);
    expect(() => make("a\\b", "personal")).toThrow(RangeError);
    expect(() => make(" ", "personal")).toThrow(RangeError);
    expect(() => make("Kowhai", "x' or '1")).toThrow(RangeError);
  });
});
