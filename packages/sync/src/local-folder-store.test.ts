import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { LibrarySync } from "./library-sync";
import { LocalFolderStore } from "./local-folder-store";

function folder(): string {
  return join(mkdtempSync(join(tmpdir(), "kowhai-sync-")), "library");
}

describe("LocalFolderStore", () => {
  it("lets two app profiles on one computer share a library through a folder", async () => {
    const shared = folder();
    const first = new Y.Doc();
    const second = new Y.Doc();
    const firstSync = new LibrarySync({ doc: first, deviceId: "profile-a", store: new LocalFolderStore(shared) });
    const secondSync = new LibrarySync({ doc: second, deviceId: "profile-b", store: new LocalFolderStore(shared) });
    first.getText("note").insert(0, "from a");
    second.getText("note").insert(0, "from b, ");
    expect((await firstSync.sync()).ok).toBe(true);
    expect((await secondSync.sync()).ok).toBe(true);
    expect((await firstSync.sync()).ok).toBe(true);
    expect(first.getText("note").toJSON()).toBe(second.getText("note").toJSON());
    expect(first.getText("note").length).toBe(14);
    expect(readdirSync(shared).sort()).toEqual(["device-profile-a.kowhai", "device-profile-b.kowhai"]);
  });

  it("changes the version only when the content changes", async () => {
    const store = new LocalFolderStore(folder());
    const created = await store.create("device-a.kowhai", new Uint8Array([1]));
    const same = await store.update(created.id, new Uint8Array([1]));
    const changed = await store.update(created.id, new Uint8Array([2]));
    expect(same.version).toBe(created.version);
    expect(changed.version).not.toBe(created.version);
    expect((await store.list()).map((file) => file.version)).toEqual([changed.version]);
  });

  it("skips hidden and temporary files when listing", async () => {
    const path = folder();
    const store = new LocalFolderStore(path);
    await store.create("device-a.kowhai", new Uint8Array([1]));
    writeFileSync(join(path, ".device-a.kowhai.123.tmp"), "half written");
    expect((await store.list()).map((file) => file.name)).toEqual(["device-a.kowhai"]);
  });

  it("refuses names that leave the folder", async () => {
    const store = new LocalFolderStore(folder());
    for (const name of ["../x.kowhai", "a/b.kowhai", "", ".hidden"]) {
      await expect(store.create(name, new Uint8Array([1]))).rejects.toMatchObject({ retryable: false });
    }
  });
});
