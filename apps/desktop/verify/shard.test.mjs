import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseShard, shardOf } from "./shard.mjs";

const runScript = join(dirname(fileURLToPath(import.meta.url)), "run.mjs");

function list(...args) {
  const result = spawnSync(process.execPath, [runScript, "--list", ...args], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.split("\n").filter((line) => /^[a-z0-9-]+$/u.test(line));
}

describe("parseShard", () => {
  it("reads index and total", () => {
    expect(parseShard("1/2")).toEqual({ index: 1, total: 2 });
    expect(parseShard("3/3")).toEqual({ index: 3, total: 3 });
  });

  it.each(["0/2", "3/2", "1/0", "a/2", "1", "1/2/3", "-1/2", "1.5/2", ""])("rejects %j", (text) => {
    expect(() => parseShard(text)).toThrow(/--shard/);
  });
});

describe("shardOf", () => {
  const names = Array.from({ length: 11 }, (_, i) => `feature-${String(i)}`);

  it.each([1, 2, 3, 4, 11, 15])("puts every name in exactly one of %i shards, in order, sizes within one", (total) => {
    const shards = Array.from({ length: total }, (_, i) => shardOf(names, { index: i + 1, total }));
    expect(shards.flat()).toEqual(names);
    const sizes = shards.map((shard) => shard.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it("gives the same shard every time", () => {
    expect(shardOf(names, { index: 2, total: 3 })).toEqual(shardOf([...names], { index: 2, total: 3 }));
  });
});

describe("run.mjs --list", () => {
  it("lists every registered feature in exactly one of two shards", () => {
    const all = list();
    expect(all).toContain("open-app");
    expect(new Set(all).size).toBe(all.length);
    const first = list("--shard=1/2");
    const second = list("--shard=2/2");
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThan(0);
    expect([...first, ...second]).toEqual(all);
  }, 60_000);

  it("shards the features named with --feature", () => {
    expect(list("--feature", "open-app", "--feature", "app-shell", "--feature", "read-pdf", "--shard=2/2")).toEqual(["app-shell", "read-pdf"]);
  }, 60_000);
});
