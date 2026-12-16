import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadAutoSync, saveAutoSync } from "./sync-settings";

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "kowhai-sync-settings-"));
}

describe("automatic sync setting", () => {
  it("is on when nothing was saved", async () => {
    expect(await loadAutoSync(await tempDir())).toBe(true);
  });

  it("remembers off and on", async () => {
    const dataDir = await tempDir();
    await saveAutoSync(dataDir, false);
    expect(await loadAutoSync(dataDir)).toBe(false);
    expect((await readFile(join(dataDir, "auto-sync"), "utf8")).trim()).toBe("off");
    await saveAutoSync(dataDir, true);
    expect(await loadAutoSync(dataDir)).toBe(true);
  });

  it("treats anything but off as on", async () => {
    const dataDir = await tempDir();
    await writeFile(join(dataDir, "auto-sync"), "maybe\n");
    expect(await loadAutoSync(dataDir)).toBe(true);
  });
});
