import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function writeShim(folder, cli, name) {
  if (process.platform === "win32") {
    const shim = join(folder, `${name}.cmd`);
    writeFileSync(shim, `@"${process.execPath}" "${cli}" ${name}\r\n`);
    return shim;
  }
  const shim = join(folder, name);
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${cli}" ${name}\n`);
  chmodSync(shim, 0o755);
  return shim;
}

export function fakeAgentEnv(folder, cli) {
  return { KOWHAI_CLAUDE_PATH: writeShim(folder, cli, "claude"), KOWHAI_CODEX_PATH: writeShim(folder, cli, "codex") };
}

export function isProcessRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
