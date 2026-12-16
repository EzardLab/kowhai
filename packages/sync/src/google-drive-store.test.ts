import { describe, expect, it } from "vitest";
import { GoogleDriveStore } from "./google-drive-store";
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
