import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { removeWorkFolder } from "./work-folder";

function busy(): never {
  throw Object.assign(new Error("EBUSY: resource busy or locked, rmdir"), { code: "EBUSY" });
}

describe("removeWorkFolder", () => {
  it("removes the folder and what is in it right away", () => {
    const dir = mkdtempSync(join(tmpdir(), "kowhai-work-"));
    writeFileSync(join(dir, "page-001.txt"), "text");
    removeWorkFolder(dir);
    expect(existsSync(dir)).toBe(false);
  });

  it("does not throw when a process still holds the folder, and tries again later", () => {
    const later: string[] = [];
    expect(() => {
      removeWorkFolder("held", busy, (dir) => {
        later.push(dir);
        return Promise.resolve();
      });
    }).not.toThrow();
    expect(later).toEqual(["held"]);
  });

  it("swallows a failure of the later try too", async () => {
    let settled = false;
    removeWorkFolder("held", busy, () => {
      const failed = Promise.reject(new Error("still busy"));
      failed.catch(() => undefined).finally(() => {
        settled = true;
      });
      return failed;
    });
    await new Promise((done) => setTimeout(done, 0));
    expect(settled).toBe(true);
  });
});
