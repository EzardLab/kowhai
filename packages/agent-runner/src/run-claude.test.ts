import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { runClaude, type ClaudeEvent, type RunClaudeOptions } from "./run-claude";

const fixture = fileURLToPath(new URL("../test/fake-claude.mjs", import.meta.url));
const isWindows = process.platform === "win32";

function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), `kowhai-${prefix}-`));
}

function installFakeClaude(): string {
  const bin = tempDir("bin");
  if (isWindows) {
    writeFileSync(join(bin, "claude.cmd"), `@"${process.execPath}" "${fixture}" %*\r\n`);
  } else {
    const shim = join(bin, "claude");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fixture}" "$@"\n`);
    chmodSync(shim, 0o755);
  }
  return bin;
}

const fakeBin = installFakeClaude();

function fakeEnv(mode: string, extra: Record<string, string> = {}): Record<string, string | undefined> {
  const pathKey = isWindows ? "Path" : "PATH";
  const base: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase() !== "PATH") {
      base[key] = value;
    }
  }
  return { ...base, [pathKey]: `${fakeBin}${isWindows ? ";" : ":"}${process.env["PATH"] ?? process.env["Path"] ?? ""}`, FAKE_CLAUDE_MODE: mode, ...extra };
}

function run(mode: string, overrides: Partial<RunClaudeOptions> = {}, extraEnv: Record<string, string> = {}) {
  return runClaude({
    prompt: "hello",
    cwd: tempDir("cwd"),
    timeoutMs: 15_000,
    env: fakeEnv(mode, extraEnv),
    homeDir: tempDir("home"),
    ...overrides,
  });
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitUntil(probe: () => boolean, timeoutMs = 8_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (probe()) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  return probe();
}

const echoSchema = z.object({ prompt: z.string(), args: z.array(z.string()), cwd: z.string(), hasApiKey: z.boolean() });

function echoed(text: string): z.output<typeof echoSchema> {
  const parsed = parseJson(echoSchema, text);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.value;
}

describe("runClaude with a fake claude on PATH", { timeout: 30_000 }, () => {
  it("passes the prompt on stdin, runs in cwd and streams events", async () => {
    const cwd = tempDir("work");
    const events: ClaudeEvent[] = [];
    const prompt = "論文 \"quotes\" & 100% <tags>\nsecond line";
    const result = await run("success", { prompt, cwd, onEvent: (event) => events.push(event) });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const echo = echoed(result.text);
    expect(echo.prompt).toBe(prompt);
    expect(realpathSync(echo.cwd)).toBe(realpathSync(cwd));
    expect(echo.args.slice(0, 4)).toEqual(["-p", "--output-format", "stream-json", "--verbose"]);
    expect(result.sessionId).toBe("fake-session");
    expect(result.numTurns).toBe(1);
    expect(events).toEqual([
      { kind: "init", sessionId: "fake-session", model: "fake-model" },
      { kind: "other", type: "system" },
      { kind: "text", text: `echo: ${prompt}` },
    ]);
  });

  it("passes a JSON schema with shell characters through unchanged", async () => {
    const jsonSchema = {
      type: "object",
      description: "He said \"hi\" & 100% <ok> ^ | (x) !bang %PATH% back\\slash\\",
      properties: { claims: { type: "array", items: { type: "string" } } },
    };
    const result = await run("success", { jsonSchema, allowedTools: ["Read", "Bash(git log:*)"], maxTurns: 3 });
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) {
      return;
    }
    expect(result.structured).toEqual({ schema: jsonSchema });
    const args = echoed(result.text).args;
    expect(args).toContain("--max-turns");
    expect(args[args.indexOf("--max-turns") + 1]).toBe("3");
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("Read,Bash(git log:*)");
  });

  it("does not pass ANTHROPIC_API_KEY so claude uses the person's own login", async () => {
    const result = await run("success", {}, { ANTHROPIC_API_KEY: "sk-test-not-a-key" });
    expect(result.ok && echoed(result.text).hasApiKey).toBe(false);
  });

  it("reads output split across chunks with CRLF line ends", async () => {
    const result = await run("chunked");
    expect(result).toMatchObject({ ok: true, text: "chunked ok" });
  });

  it("reports claude's own error, such as not being logged in", async () => {
    const result = await run("not-logged-in");
    expect(result).toEqual({
      ok: false,
      error: { kind: "claude-error", message: "Not logged in · Please run /login", sessionId: "fake-session", exitCode: 1 },
    });
  });

  it("reports a crash with its exit code and stderr", async () => {
    const result = await run("crash");
    expect(result).toMatchObject({ ok: false, error: { kind: "exited", exitCode: 3 } });
    expect(!result.ok && result.error.kind === "exited" && result.error.stderr).toContain("boom");
  });

  it("reports output that is not stream-json", async () => {
    expect(await run("garbage")).toMatchObject({ ok: false, error: { kind: "bad-output" } });
  });

  it("reports a run that ends without a result line", async () => {
    expect(await run("no-result")).toMatchObject({
      ok: false,
      error: { kind: "bad-output", message: "claude exited without a result line" },
    });
  });

  it("stops claude and its child processes on timeout", async () => {
    const pidFile = join(tempDir("pid"), "child.pid");
    const started = Date.now();
    const result = await run("hang", { timeoutMs: 2_000 }, { FAKE_CLAUDE_PID_FILE: pidFile });
    expect(result).toEqual({ ok: false, error: { kind: "timeout", timeoutMs: 2_000 } });
    expect(Date.now() - started).toBeLessThan(12_000);
    expect(existsSync(pidFile)).toBe(true);
    const grandchild = Number(readFileSync(pidFile, "utf8"));
    expect(await waitUntil(() => !isAlive(grandchild))).toBe(true);
  });

  it("stops claude and its child processes when cancelled", async () => {
    const pidFile = join(tempDir("pid"), "child.pid");
    const controller = new AbortController();
    const result = await run(
      "hang",
      {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.kind === "init") {
            setTimeout(() => {
              controller.abort();
            }, 300);
          }
        },
      },
      { FAKE_CLAUDE_PID_FILE: pidFile },
    );
    expect(result).toEqual({ ok: false, error: { kind: "cancelled" } });
    const grandchild = Number(readFileSync(pidFile, "utf8"));
    expect(await waitUntil(() => !isAlive(grandchild))).toBe(true);
  });

  it("does not start claude when already cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await run("success", { signal: controller.signal })).toEqual({ ok: false, error: { kind: "cancelled" } });
  });
});

describe("runClaude without a usable claude", () => {
  it("reports a missing claude with the places it looked", async () => {
    const missing = join(tempDir("none"), isWindows ? "claude.exe" : "claude");
    const result = await runClaude({ prompt: "hi", cwd: tempDir("cwd"), timeoutMs: 5_000, claudePath: missing });
    expect(result).toEqual({ ok: false, error: { kind: "not-installed", searched: [missing] } });
  });

  it("reports a working folder that does not exist", async () => {
    const cwd = join(tempDir("cwd"), "gone");
    const result = await runClaude({ prompt: "hi", cwd, timeoutMs: 5_000, claudePath: fixture });
    expect(result).toEqual({ ok: false, error: { kind: "bad-cwd", cwd } });
  });

  it("rejects options that are not safe to pass", () => {
    expect(() => runClaude({ prompt: "hi", cwd: ".", timeoutMs: 5_000, maxTurns: 0 })).toThrow(RangeError);
    expect(() => runClaude({ prompt: "hi", cwd: ".", timeoutMs: 5_000, allowedTools: ["Read && calc"] })).toThrow(RangeError);
  });
});
