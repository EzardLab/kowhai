import { CloudflareStore, LocalFolderStore, LocalPaperFiles } from "@kowhai/sync";
import { describe, expect, it } from "vitest";
import { syncChoiceOf, syncStoresFor } from "./sync-remote";

const token = "a-token-of-twenty-chars";

describe("syncChoiceOf", () => {
  it("syncs through Google Drive when no test remote is set", () => {
    expect(syncChoiceOf({})).toEqual({ ok: true, choice: { kind: "drive" } });
    expect(syncChoiceOf({ KOWHAI_SYNC_FOLDER: "", KOWHAI_SYNC_URL: "", KOWHAI_SYNC_TOKEN: "" })).toEqual({ ok: true, choice: { kind: "drive" } });
  });

  it("uses the sync folder as before", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_FOLDER: "/tmp/shared" })).toEqual({ ok: true, choice: { kind: "folder", folder: "/tmp/shared" } });
  });

  it("uses the Kowhai cloud with the personal library by default", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "https://sync.example.org", KOWHAI_SYNC_TOKEN: token })).toEqual({
      ok: true,
      choice: { kind: "cloud", baseUrl: "https://sync.example.org/", token, libraryId: "personal" },
    });
  });

  it("uses the library named in KOWHAI_SYNC_LIBRARY", () => {
    const chosen = syncChoiceOf({ KOWHAI_SYNC_URL: "https://sync.example.org/", KOWHAI_SYNC_TOKEN: token, KOWHAI_SYNC_LIBRARY: "lab-2026" });
    expect(chosen).toMatchObject({ ok: true, choice: { kind: "cloud", libraryId: "lab-2026" } });
  });

  it("allows plain http only on this computer", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "http://127.0.0.1:8787", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: true, choice: { kind: "cloud", baseUrl: "http://127.0.0.1:8787/" } });
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "http://localhost:8787/", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: true, choice: { kind: "cloud" } });
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "http://sync.example.org", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: false });
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "http://localhost.example.org", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: false });
  });

  it("refuses an address that is not a web address or carries a user name", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "sync.example.org", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: false });
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "ftp://sync.example.org", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: false });
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "https://me:secret@sync.example.org", KOWHAI_SYNC_TOKEN: token })).toMatchObject({ ok: false });
  });

  it("refuses a short token or one with spaces, without repeating it", () => {
    for (const bad of ["short-token", "a token with spaces in it", "line\nbreak-in-the-token"]) {
      const chosen = syncChoiceOf({ KOWHAI_SYNC_URL: "https://sync.example.org", KOWHAI_SYNC_TOKEN: bad });
      expect(chosen.ok).toBe(false);
      expect(JSON.stringify(chosen)).not.toContain(bad);
    }
  });

  it("refuses a cloud address without a token, or a token without an address", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "https://sync.example.org" })).toMatchObject({ ok: false });
    const tokenOnly = syncChoiceOf({ KOWHAI_SYNC_TOKEN: token });
    expect(tokenOnly).toMatchObject({ ok: false });
    expect(JSON.stringify(tokenOnly)).not.toContain(token);
  });

  it("refuses a library id the cloud would not accept", () => {
    expect(syncChoiceOf({ KOWHAI_SYNC_URL: "https://sync.example.org", KOWHAI_SYNC_TOKEN: token, KOWHAI_SYNC_LIBRARY: "../other" })).toMatchObject({ ok: false });
  });

  it("refuses to guess when both the folder and the cloud are set", () => {
    const both = syncChoiceOf({ KOWHAI_SYNC_FOLDER: "/tmp/shared", KOWHAI_SYNC_URL: "https://sync.example.org", KOWHAI_SYNC_TOKEN: token });
    expect(both).toMatchObject({ ok: false });
    expect(both.ok ? "" : both.message).toContain("KOWHAI_SYNC_FOLDER");
    expect(JSON.stringify(both)).not.toContain(token);
  });
});

describe("syncStoresFor", () => {
  it("has no store for Google Drive, which signs in later", () => {
    expect(syncStoresFor({ kind: "drive" })).toBeUndefined();
  });

  it("gives the folder store and its papers folder for a sync folder", () => {
    const stores = syncStoresFor({ kind: "folder", folder: "/tmp/shared" });
    expect(stores?.mode).toBe("folder");
    expect(stores?.store).toBeInstanceOf(LocalFolderStore);
    expect(stores?.paperStore).toBeInstanceOf(LocalPaperFiles);
  });

  it("gives one cloud store for both the library and its PDFs", () => {
    const stores = syncStoresFor({ kind: "cloud", baseUrl: "https://sync.example.org/", token, libraryId: "personal" });
    expect(stores?.mode).toBe("cloud");
    expect(stores?.store).toBeInstanceOf(CloudflareStore);
    expect(stores?.paperStore).toBe(stores?.store);
  });
});
