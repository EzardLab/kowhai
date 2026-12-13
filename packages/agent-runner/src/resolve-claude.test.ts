import { describe, expect, it } from "vitest";
import { resolveClaude, type ResolveInput } from "./resolve-claude";

function input(overrides: Partial<ResolveInput>, files: readonly string[]): ResolveInput {
  return {
    platform: "linux",
    env: {},
    homeDir: "/home/ez",
    explicitPath: undefined,
    isFile: (path) => files.includes(path),
    ...overrides,
  };
}

describe("resolveClaude", () => {
  it("finds claude on PATH first", () => {
    expect(resolveClaude(input({ env: { PATH: "/usr/bin:/opt/tools" } }, ["/opt/tools/claude", "/home/ez/.local/bin/claude"])))
      .toEqual({ found: true, path: "/opt/tools/claude", viaCmd: false });
  });

  it("falls back to the native installer folder when a GUI app has a short PATH", () => {
    expect(resolveClaude(input({ platform: "darwin", env: { PATH: "/usr/bin:/bin" } }, ["/home/ez/.local/bin/claude"])))
      .toEqual({ found: true, path: "/home/ez/.local/bin/claude", viaCmd: false });
  });

  it("falls back to Homebrew on macOS", () => {
    expect(resolveClaude(input({ platform: "darwin", env: {} }, ["/opt/homebrew/bin/claude"])))
      .toMatchObject({ found: true, path: "/opt/homebrew/bin/claude" });
  });

  it("uses PATHEXT and any casing of Path on Windows", () => {
    const result = resolveClaude(input({
      platform: "win32",
      homeDir: "C:\\Users\\ez",
      env: { Path: "C:\\Windows;\"C:\\Program Files\\nodejs\"", PATHEXT: ".COM;.EXE;.BAT;.CMD;.PS1" },
    }, ["C:\\Program Files\\nodejs\\claude.cmd"]));
    expect(result).toEqual({ found: true, path: "C:\\Program Files\\nodejs\\claude.cmd", viaCmd: true });
  });

  it("prefers claude.exe over claude.cmd in the same folder", () => {
    expect(resolveClaude(input({ platform: "win32", homeDir: "C:\\Users\\ez", env: { PATH: "C:\\bin" } }, ["C:\\bin\\claude.cmd", "C:\\bin\\claude.exe"])))
      .toEqual({ found: true, path: "C:\\bin\\claude.exe", viaCmd: false });
  });

  it("falls back to the native installer and npm folders on Windows", () => {
    const env = { APPDATA: "C:\\Users\\ez\\AppData\\Roaming" };
    expect(resolveClaude(input({ platform: "win32", homeDir: "C:\\Users\\ez", env }, ["C:\\Users\\ez\\AppData\\Roaming\\npm\\claude.cmd"])))
      .toEqual({ found: true, path: "C:\\Users\\ez\\AppData\\Roaming\\npm\\claude.cmd", viaCmd: true });
  });

  it("lists every place it looked when claude is missing", () => {
    const result = resolveClaude(input({ env: { PATH: "/usr/bin" } }, []));
    expect(result).toEqual({
      found: false,
      searched: ["/usr/bin/claude", "/home/ez/.local/bin/claude", "/home/ez/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"],
    });
  });

  it("uses only an explicit path when one is given", () => {
    expect(resolveClaude(input({ explicitPath: "/x/claude", env: { PATH: "/usr/bin" } }, ["/usr/bin/claude"])))
      .toEqual({ found: false, searched: ["/x/claude"] });
  });
});
