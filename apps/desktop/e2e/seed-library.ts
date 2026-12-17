import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { addPaper, ensureMember, openLibrary } from "@kowhai/core";
import { deviceFileName, encodeDeviceFile } from "@kowhai/sync";
import * as Y from "yjs";

export function writeSeedDevice(folder: string, deviceId: string, titles: readonly string[]): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-14T00:00:00.000Z", newId: () => `${deviceId}-${(next += 1)}` });
  const member = ensureMember(library, { id: deviceId, name: deviceId, color: "#1F3B2D" });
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
