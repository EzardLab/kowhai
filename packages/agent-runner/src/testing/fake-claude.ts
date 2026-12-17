import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const fakeClaudeScript = fileURLToPath(new URL("../../test/fake-claude.mjs", import.meta.url));
export const isWindows = process.platform === "win32";

export function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), `kowhai-${prefix}-`));
}

function installFakeClaude(): string {
  const bin = tempDir("bin");
  if (isWindows) {
    writeFileSync(join(bin, "claude.cmd"), `@"${process.execPath}" "${fakeClaudeScript}" %*\r\n`);
  } else {
    const shim = join(bin, "claude");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeClaudeScript}" "$@"\n`);
    chmodSync(shim, 0o755);
  }
  return bin;
}

let fakeBin: string | undefined;

export function fakeEnv(mode: string, extra: Record<string, string> = {}): Record<string, string | undefined> {
  fakeBin ??= installFakeClaude();
  const pathKey = isWindows ? "Path" : "PATH";
  const base: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase() !== "PATH") {
      base[key] = value;
    }
  }
  return { ...base, [pathKey]: `${fakeBin}${isWindows ? ";" : ":"}${process.env["PATH"] ?? process.env["Path"] ?? ""}`, FAKE_CLAUDE_MODE: mode, ...extra };
}
