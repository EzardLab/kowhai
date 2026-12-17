import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, ensureMember, openLibrary } from "@kowhai/core";
import { deviceFileName, encodeDeviceFile } from "@kowhai/sync";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { exportCheck, exportFromSyncFolder, readSyncFolder } from "./export-folder.ts";

const now = new Date("2026-12-17T01:00:00.000Z");
const folders: string[] = [];

function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "library-cli-"));
  folders.push(folder);
  return folder;
}

function writeDevice(folder: string, deviceId: string, titles: readonly string[]): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-17T00:00:00.000Z", newId: () => `${deviceId}-${String((next += 1))}` });
  const member = ensureMember(library, { id: deviceId, name: `Reader ${deviceId}`, color: "#1F3B2D" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  for (const title of titles) {
    const added = addPaper(library, member.value.id, { csl: { type: "article-journal", title } });
    if (!added.ok) {
      throw new Error(added.message);
    }
  }
  writeFileSync(join(folder, deviceFileName(deviceId)), encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe("readSyncFolder", () => {
  it("merges every device file and leaves the folder as it was", async () => {
    const sync = tempFolder();
    writeDevice(sync, "laptop", ["Digital twins of reactors"]);
    writeDevice(sync, "desktop", ["Reduced order models"]);
    writeFileSync(join(sync, "device-broken.kowhai"), "not a device file");
    writeFileSync(join(sync, "notes.txt"), "ignored");
    const before = readdirSync(sync).sort();

    const loaded = await readSyncFolder(sync);

    expect(loaded.devices).toEqual(["desktop", "laptop"]);
    expect(loaded.skipped).toEqual(["device-broken.kowhai"]);
    expect(loaded.library.doc.getMap("papers").size).toBe(2);
    expect(readdirSync(sync).sort()).toEqual(before);
  });
});

describe("exportFromSyncFolder", { timeout: 30_000 }, () => {
  it("exports, passes the format check and commits once for an unchanged library", async () => {
    const sync = tempFolder();
    const out = join(tempFolder(), "kowhai-library");
    writeDevice(sync, "laptop", ["Digital twins of reactors", "Reduced order models"]);

    const first = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, now });
    expect(first.ok).toBe(true);
    expect(first.text).toContain("exported 2 papers as Reader laptop (laptop)");
    expect(first.text).toMatch(/committed: [0-9a-f]{7}/);

    const second = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, now });
    expect(second.ok).toBe(true);
    expect(second.text).toMatch(/unchanged since commit [0-9a-f]{7}/);

    const checked = await exportCheck(out);
    expect(checked.ok).toBe(true);
    expect(checked.text).toContain("passes the export format check");
    expect(checked.text).toContain("papers: 2");
    expect(checked.text).toContain("git commits: 1");
    expect(checked.text).toContain("Export from Kowhai (2026-12-17T01:00:00.000Z)");
  });

  it("asks which member to export as when there are several", async () => {
    const sync = tempFolder();
    const out = join(tempFolder(), "kowhai-library");
    writeDevice(sync, "laptop", ["Digital twins of reactors"]);
    writeDevice(sync, "desktop", ["Reduced order models"]);

    const unsure = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, now });
    expect(unsure).toEqual({ ok: false, text: "Pick the member to export as with --as <member id>. Members: desktop, laptop" });

    const unknown = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, memberId: "phone", now });
    expect(unknown).toEqual({ ok: false, text: "No member phone. Members: desktop, laptop" });

    const chosen = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, memberId: "desktop", now });
    expect(chosen.ok).toBe(true);
    expect(chosen.text).toContain("exported 2 papers as Reader desktop (desktop)");
  });

  it("refuses a folder that holds other files", async () => {
    const sync = tempFolder();
    const out = tempFolder();
    writeDevice(sync, "laptop", ["Digital twins of reactors"]);
    writeFileSync(join(out, "thesis.docx"), "mine");

    const result = await exportFromSyncFolder({ syncFolder: sync, outFolder: out, now });

    expect(result.ok).toBe(false);
    expect(result.text).toContain("already holds other files");
    expect(readdirSync(out)).toEqual(["thesis.docx"]);
  });

  it("says when the sync folder is missing or empty", async () => {
    const out = join(tempFolder(), "kowhai-library");
    const missing = join(tempFolder(), "nowhere");
    expect(await exportFromSyncFolder({ syncFolder: missing, outFolder: out, now })).toEqual({ ok: false, text: `${missing}: no such folder` });
    const empty = tempFolder();
    expect(await exportFromSyncFolder({ syncFolder: empty, outFolder: out, now })).toEqual({ ok: false, text: `${empty}: no device files to read` });
  });
});

describe("exportCheck", { timeout: 30_000 }, () => {
  it("names the problems in a folder that was edited by hand", async () => {
    const sync = tempFolder();
    const out = join(tempFolder(), "kowhai-library");
    writeDevice(sync, "laptop", ["Digital twins of reactors"]);
    await exportFromSyncFolder({ syncFolder: sync, outFolder: out, now });
    rmSync(join(out, "library.bib"));
    writeFileSync(join(out, "stray.txt"), "hello");

    const checked = await exportCheck(out);

    expect(checked.ok).toBe(false);
    expect(checked.text).toContain("does not pass the export format check");
    expect(checked.text).toContain("  library.bib is missing");
    expect(checked.text).toContain("  stray.txt is not part of the format");
  });

  it("says when the folder does not exist", async () => {
    const missing = join(tempFolder(), "nowhere");
    expect(await exportCheck(missing)).toEqual({ ok: false, text: `${missing}: no such folder` });
  });
});
