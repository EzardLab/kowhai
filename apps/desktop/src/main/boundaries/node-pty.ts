import { chmodSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

type NodePty = typeof import("node-pty");

export function loadNodePty(packagedFolder: string | undefined): NodePty {
  const load = createRequire(__filename);
  const entry = load.resolve(packagedFolder ?? "node-pty");
  if (process.platform === "darwin" && packagedFolder === undefined) {
    chmodSync(join(dirname(entry), "..", "prebuilds", `darwin-${process.arch}`, "spawn-helper"), 0o755);
  }
  return load(entry) as NodePty;
}
