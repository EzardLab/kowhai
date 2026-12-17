import { rmSync } from "node:fs";
import { rm } from "node:fs/promises";

export type RemoveNow = (dir: string) => void;
export type RemoveLater = (dir: string) => Promise<void>;

const removeNow: RemoveNow = (dir) => {
  rmSync(dir, { recursive: true, force: true });
};

const removeLater: RemoveLater = (dir) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });

export function removeWorkFolder(dir: string, now: RemoveNow = removeNow, later: RemoveLater = removeLater): void {
  try {
    now(dir);
  } catch {
    later(dir).catch(() => undefined);
  }
}
