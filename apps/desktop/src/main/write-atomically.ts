import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const heldByAnotherProgram: readonly unknown[] = ["EPERM", "EACCES", "EBUSY"];
const longestWaitMs = 100;

export interface ReplaceOptions {
  readonly giveUpAfterMs?: number;
  readonly replace?: (from: string, to: string) => Promise<void>;
}

export async function writeAtomically(path: string, bytes: Uint8Array | string, { giveUpAfterMs = 5_000, replace = rename }: ReplaceOptions = {}): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  const deadline = Date.now() + giveUpAfterMs;
  for (let waitMs = 5; ; waitMs = Math.min(waitMs * 2, longestWaitMs)) {
    try {
      await replace(temporary, path);
      return;
    } catch (error) {
      const held = error instanceof Error && heldByAnotherProgram.includes(Reflect.get(error, "code"));
      if (!held || Date.now() + waitMs > deadline) {
        await rm(temporary, { force: true });
        throw error;
      }
      await wait(waitMs);
    }
  }
}
