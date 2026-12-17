import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildInputs, buildOutputs, buildState } from "./build-freshness.mjs";

let root;
let appDir;

const at = (seconds) => new Date(1_700_000_000_000 + seconds * 1000);

async function put(path, seconds) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, "x");
  await utimes(path, at(seconds), at(seconds));
}

function state() {
  return buildState({ inputs: buildInputs(appDir, root), outputs: buildOutputs(appDir), root });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "kowhai-freshness-"));
  appDir = join(root, "apps/desktop");
  await put(join(appDir, "src/renderer/App.tsx"), 10);
  await put(join(appDir, "electron.vite.config.ts"), 10);
  await put(join(appDir, "package.json"), 10);
  await put(join(root, "packages/core/src/index.ts"), 10);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("buildState", () => {
  it("reports a missing build", async () => {
    expect(await state()).toEqual({ state: "missing", missing: "apps/desktop/out/main/index.js" });
  });

  it("reports a build newer than every source as fresh", async () => {
    await put(join(appDir, "out/main/index.js"), 20);
    await put(join(appDir, "out/renderer/index.html"), 20);
    expect(await state()).toEqual({ state: "fresh" });
  });

  it("names app and package sources changed after the build", async () => {
    await put(join(appDir, "out/main/index.js"), 20);
    await put(join(appDir, "out/renderer/index.html"), 20);
    await put(join(appDir, "src/renderer/App.tsx"), 30);
    await put(join(root, "packages/core/src/index.ts"), 30);
    expect(await state()).toEqual({
      state: "stale",
      newer: ["apps/desktop/src/renderer/App.tsx", "packages/core/src/index.ts"],
    });
  });

  it("compares against the older of the two outputs", async () => {
    await put(join(appDir, "out/main/index.js"), 40);
    await put(join(appDir, "out/renderer/index.html"), 20);
    await put(join(appDir, "src/renderer/App.tsx"), 30);
    expect((await state()).state).toBe("stale");
  });

  it("ignores tests, node_modules and hidden folders", async () => {
    await put(join(appDir, "out/main/index.js"), 20);
    await put(join(appDir, "out/renderer/index.html"), 20);
    await put(join(root, "packages/core/src/library.test.ts"), 30);
    await put(join(root, "packages/core/node_modules/x/index.js"), 30);
    await put(join(root, "packages/core/.turbo/log"), 30);
    expect(await state()).toEqual({ state: "fresh" });
  });
});
