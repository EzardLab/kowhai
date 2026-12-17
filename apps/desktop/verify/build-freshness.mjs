import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";

const skipped = new Set(["node_modules", "out", "dist", "coverage", "test-results"]);
const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/;

export function buildInputs(appDir, repoRoot) {
  return [
    join(appDir, "src"),
    join(appDir, "electron.vite.config.ts"),
    join(appDir, "package.json"),
    join(repoRoot, "packages"),
  ];
}

export function buildOutputs(appDir) {
  return [join(appDir, "out/main/index.js"), join(appDir, "out/renderer/index.html")];
}

async function mtimeOf(path) {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return undefined;
  }
}

async function* files(path) {
  let info;
  try {
    info = await stat(path);
  } catch {
    return;
  }
  if (info.isFile()) {
    yield { path, mtimeMs: info.mtimeMs };
    return;
  }
  if (!info.isDirectory()) {
    return;
  }
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (skipped.has(entry.name) || entry.name.startsWith(".")) {
      continue;
    }
    if (entry.isFile() && testFile.test(entry.name)) {
      continue;
    }
    yield* files(join(path, entry.name));
  }
}

export async function buildState({ inputs, outputs, root }) {
  const builtAt = [];
  for (const output of outputs) {
    const mtime = await mtimeOf(output);
    if (mtime === undefined) {
      return { state: "missing", missing: relative(root, output) };
    }
    builtAt.push(mtime);
  }
  const oldest = Math.min(...builtAt);
  const newer = [];
  for (const input of inputs) {
    for await (const file of files(input)) {
      if (file.mtimeMs > oldest) {
        newer.push(relative(root, file.path));
      }
    }
  }
  return newer.length === 0 ? { state: "fresh" } : { state: "stale", newer: newer.sort() };
}
