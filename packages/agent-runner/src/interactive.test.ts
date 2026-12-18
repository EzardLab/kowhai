import { describe, expect, it } from "vitest";
import { interactiveCommand } from "./interactive";

const windows = { platform: "win32", homeDir: "C:\\Users\\ez" } as const;

describe("interactiveCommand", () => {
  it("starts claude.exe directly", () => {
    const command = interactiveCommand("claude", {
      ...windows,
      env: { Path: "C:\\bin" },
      explicitPath: undefined,
      isFile: (path) => path === "C:\\bin\\claude.exe",
    });
    expect(command).toMatchObject({ found: true, file: "C:\\bin\\claude.exe", args: [] });
  });

  it("starts an npm codex.cmd through cmd.exe with the path escaped", () => {
    const command = interactiveCommand("codex", {
      ...windows,
      env: { APPDATA: "C:\\Users\\e z\\AppData\\Roaming", ComSpec: "C:\\Windows\\cmd.exe" },
      explicitPath: undefined,
      isFile: (path) => path.endsWith("npm\\codex.cmd"),
    });
    expect(command).toMatchObject({
      found: true,
      file: "C:\\Windows\\cmd.exe",
      args: '/d /s /c "C:\\Users\\e^ z\\AppData\\Roaming\\npm\\codex.cmd"',
    });
  });

  it("looks for codex, not claude, and lists where it looked", () => {
    const command = interactiveCommand("codex", {
      platform: "darwin",
      homeDir: "/Users/ez",
      env: { PATH: "/usr/bin" },
      explicitPath: undefined,
      isFile: (path) => path.endsWith("/claude"),
    });
    expect(command).toEqual({
      found: false,
      searched: ["/usr/bin/codex", "/Users/ez/.local/bin/codex", "/opt/homebrew/bin/codex", "/usr/local/bin/codex"],
    });
  });

  it("keeps API keys out, so the person's own sign-in is used, and puts the CLI's folder first on PATH", () => {
    const command = interactiveCommand("codex", {
      platform: "linux",
      homeDir: "/home/ez",
      env: { PATH: "/usr/bin:/opt/tools", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b", LANG: "zh_TW.UTF-8" },
      explicitPath: undefined,
      isFile: (path) => path === "/opt/tools/codex",
    });
    expect(command).toMatchObject({ found: true, env: { PATH: "/opt/tools:/usr/bin:/opt/tools", LANG: "zh_TW.UTF-8" } });
    expect(command.found && Object.keys(command.env).some((key) => key.endsWith("_API_KEY"))).toBe(false);
  });
});
