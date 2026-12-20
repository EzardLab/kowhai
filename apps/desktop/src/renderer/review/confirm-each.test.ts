import { describe, expect, it } from "vitest";
import type { ReviewOutcome } from "../../shared/review";
import { confirmEach } from "./confirm-each";

describe("confirming several claims", () => {
  it("confirms them one after another, in order", async () => {
    const log: string[] = [];
    const failures = await confirmEach(["a", "b"], async (id): Promise<ReviewOutcome> => {
      log.push(`start ${id}`);
      await Promise.resolve();
      log.push(`end ${id}`);
      return { ok: true };
    });
    expect(failures).toBeNull();
    expect(log).toEqual(["start a", "end a", "start b", "end b"]);
  });

  it("goes on after a failure and reports how many failed and the first reason", async () => {
    const tried: string[] = [];
    const failures = await confirmEach(["a", "b", "c"], (id): Promise<ReviewOutcome> => {
      tried.push(id);
      if (id === "a") {
        return Promise.resolve({ ok: false, message: "gone" });
      }
      return id === "b" ? Promise.reject(new Error("closed")) : Promise.resolve({ ok: true });
    });
    expect(tried).toEqual(["a", "b", "c"]);
    expect(failures).toEqual({ count: 2, message: "gone" });
  });
});
