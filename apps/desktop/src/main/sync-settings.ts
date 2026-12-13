import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const autoSyncFile = "auto-sync";

export async function loadAutoSync(dataDir: string): Promise<boolean> {
  try {
    return (await readFile(join(dataDir, autoSyncFile), "utf8")).trim() !== "off";
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, "code") === "ENOENT") {
      return true;
    }
    throw error;
  }
}

export async function saveAutoSync(dataDir: string, on: boolean): Promise<void> {
  const path = join(dataDir, autoSyncFile);
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, on ? "on\n" : "off\n");
  await rename(temporary, path);
}
