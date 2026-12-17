import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const skipped = new Set(["node_modules", "out", "dist", "coverage", "test-results"]);
const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/;

function shown(root, path) {
  return relative(root, path).split(sep).join("/");
}

export function buildInputs(appDir, repoRoot) {
  return [
    join(appDir, "src"),
    join(appDir, "electron.vite.config.ts"),
    join(appDir, "package.json"),
    join(repoRoot, "packages"),
    join(repoRoot, "tools/library-cli/src"),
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
      return { state: "missing", missing: shown(root, output) };
    }
    builtAt.push(mtime);
  }
  const oldest = Math.min(...builtAt);
  const newer = [];
  for (const input of inputs) {
    for await (const file of files(input)) {
      if (file.mtimeMs > oldest) {
        newer.push(shown(root, file.path));
      }
    }
  }
  return newer.length === 0 ? { state: "fresh" } : { state: "stale", newer: newer.sort() };
}
