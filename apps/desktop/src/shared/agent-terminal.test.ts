import { describe, expect, it } from "vitest";
import { isTerminalEvent, parseOpenTerminal, parseTerminalSize } from "./agent-terminal";

const id = "3f0c2a52-6a52-4f0e-9d4e-0c4d7a9f1b11";

describe("parseOpenTerminal", () => {
  it("accepts claude and codex", () => {
    expect(parseOpenTerminal({ id, agent: "claude", cols: 80, rows: 24 })).toEqual({ id, agent: "claude", cols: 80, rows: 24 });
    expect(parseOpenTerminal({ id, agent: "codex", cols: 80, rows: 24 })).toBeDefined();
  });

  it("refuses any other program", () => {
    for (const agent of ["powershell", "cmd.exe", "claude --dangerously-skip-permissions", "../claude", "", undefined]) {
      expect(parseOpenTerminal({ id, agent, cols: 80, rows: 24 })).toBeUndefined();
    }
  });

  it("drops fields that would change what runs", () => {
    expect(parseOpenTerminal({ id, agent: "claude", cols: 80, rows: 24, args: ["-p"], cwd: "/", env: {} })).toEqual({ id, agent: "claude", cols: 80, rows: 24 });
  });

  it("refuses a bad id or size", () => {
    expect(parseOpenTerminal({ id: "x", agent: "claude", cols: 80, rows: 24 })).toBeUndefined();
    expect(parseTerminalSize({ cols: 0, rows: 24 })).toBeUndefined();
    expect(parseTerminalSize({ cols: 80.5, rows: 24 })).toBeUndefined();
    expect(parseTerminalSize({ cols: 80, rows: 5_000 })).toBeUndefined();
  });
});

describe("isTerminalEvent", () => {
  it("accepts output and exit, and nothing else", () => {
    expect(isTerminalEvent({ kind: "data", id, data: "hi" })).toBe(true);
    expect(isTerminalEvent({ kind: "exit", id, exitCode: 0 })).toBe(true);
    expect(isTerminalEvent({ kind: "data", id })).toBe(false);
    expect(isTerminalEvent({ kind: "other", id, data: "hi" })).toBe(false);
  });
});
