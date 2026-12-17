import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { parseStreamLine, type StreamResult } from "./boundaries/stream-line";
import { cmdLine } from "./command-line";
import { killTree } from "./kill-tree";
import { envValue, resolveClaude } from "./resolve-claude";

export type ClaudeEvent =
  | { readonly kind: "init"; readonly sessionId: string; readonly model: string | undefined }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "other"; readonly type: string };

export interface RunClaudeOptions {
  readonly prompt: string;
  readonly cwd: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: ClaudeEvent) => void;
  readonly onLine?: (line: string) => void;
  readonly jsonSchema?: Readonly<Record<string, unknown>>;
  readonly allowedTools?: readonly string[];
  readonly tools?: readonly string[];
  readonly maxTurns?: number;
  readonly claudePath?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly homeDir?: string;
}

export interface ClaudeRunSuccess {
  readonly ok: true;
  readonly text: string;
  readonly structured: unknown;
  readonly sessionId: string;
  readonly numTurns: number | undefined;
  readonly durationMs: number | undefined;
  readonly costUsd: number | undefined;
  readonly claudePath: string;
}

export type ClaudeRunError =
  | { readonly kind: "not-installed"; readonly searched: readonly string[] }
  | { readonly kind: "bad-cwd"; readonly cwd: string }
  | { readonly kind: "timeout"; readonly timeoutMs: number }
  | { readonly kind: "cancelled" }
  | { readonly kind: "claude-error"; readonly message: string; readonly sessionId: string; readonly exitCode: number | null }
  | { readonly kind: "exited"; readonly exitCode: number | null; readonly signal: string | null; readonly stderr: string }
  | { readonly kind: "bad-output"; readonly message: string; readonly stderr: string }
  | { readonly kind: "spawn-failed"; readonly message: string };

export type ClaudeRunResult = ClaudeRunSuccess | { readonly ok: false; readonly error: ClaudeRunError };

const stderrLimit = 16_384;
const closeWaitMs = 10_000;
const toolName = /^[A-Za-z0-9_.:*() -]+$/;

function fail(error: ClaudeRunError): ClaudeRunResult {
  return { ok: false, error };
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isRunnable(path: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(path).isFile()) {
      return false;
    }
    if (platform !== "win32") {
      accessSync(path, constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

function checkedToolNames(names: readonly string[], option: string): string {
  const bad = names.find((tool) => !toolName.test(tool));
  if (bad !== undefined) {
    throw new RangeError(`${option} entry has characters outside letters, digits, space and _.:*()-: ${bad}`);
  }
  return names.join(",");
}

export function claudeArgs(options: Pick<RunClaudeOptions, "jsonSchema" | "allowedTools" | "tools" | "maxTurns">): string[] {
  const args = ["-p", "--output-format", "stream-json", "--verbose"];
  if (options.maxTurns !== undefined) {
    if (!Number.isInteger(options.maxTurns) || options.maxTurns < 1) {
      throw new RangeError(`maxTurns must be a positive integer, got ${options.maxTurns}`);
    }
    args.push("--max-turns", String(options.maxTurns));
  }
  if (options.tools !== undefined) {
    args.push("--tools", checkedToolNames(options.tools, "tools"));
  }
  if (options.allowedTools !== undefined && options.allowedTools.length > 0) {
    args.push("--allowedTools", checkedToolNames(options.allowedTools, "allowedTools"));
  }
  if (options.jsonSchema !== undefined) {
    args.push("--json-schema", JSON.stringify(options.jsonSchema));
  }
  return args;
}

function childEnv(
  source: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform,
  claudeDir: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && key.toUpperCase() !== "ANTHROPIC_API_KEY") {
      env[key] = value;
    }
  }
  const pathKey = platform === "win32"
    ? Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "Path"
    : "PATH";
  const current = envValue(source, platform, "PATH");
  const separator = platform === "win32" ? ";" : ":";
  env[pathKey] = current === undefined || current === "" ? claudeDir : `${claudeDir}${separator}${current}`;
  return env;
}

function startChild(path: string, viaCmd: boolean, args: readonly string[], cwd: string, env: Record<string, string>, platform: NodeJS.Platform): ChildProcess {
  if (viaCmd) {
    const shell = envValue(env, platform, "ComSpec") ?? "cmd.exe";
    return spawn(shell, ["/d", "/s", "/c", cmdLine(path, args)], {
      cwd,
      env,
      windowsHide: true,
      windowsVerbatimArguments: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
  }
  return spawn(path, args, {
    cwd,
    env,
    windowsHide: true,
    detached: platform !== "win32",
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export function runClaude(options: RunClaudeOptions): Promise<ClaudeRunResult> {
  const platform = process.platform;
  const args = claudeArgs(options);
  if (options.signal?.aborted === true) {
    return Promise.resolve(fail({ kind: "cancelled" }));
  }
  if (!isDirectory(options.cwd)) {
    return Promise.resolve(fail({ kind: "bad-cwd", cwd: options.cwd }));
  }
  const sourceEnv = options.env ?? process.env;
  const resolved = resolveClaude({
    platform,
    env: sourceEnv,
    homeDir: options.homeDir ?? homedir(),
    explicitPath: options.claudePath,
    isFile: (path) => isRunnable(path, platform),
  });
  if (!resolved.found) {
    return Promise.resolve(fail({ kind: "not-installed", searched: resolved.searched }));
  }
  const claudePath = resolved.path;

  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = startChild(claudePath, resolved.viaCmd, args, options.cwd, childEnv(sourceEnv, platform, dirname(claudePath)), platform);
    } catch (error) {
      resolve(fail({ kind: "spawn-failed", message: error instanceof Error ? error.message : String(error) }));
      return;
    }

    let settled = false;
    let stopReason: ClaudeRunError | undefined;
    let stdoutBuffer = "";
    let stderr = "";
    let result: StreamResult | undefined;
    let firstInvalid: string | undefined;

    const timer = setTimeout(() => {
      stop({ kind: "timeout", timeoutMs: options.timeoutMs });
    }, options.timeoutMs);
    const onAbort = (): void => {
      stop({ kind: "cancelled" });
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    function finish(value: ClaudeRunResult): void {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve(value);
    }

    function stop(reason: ClaudeRunError): void {
      if (settled || stopReason !== undefined) {
        return;
      }
      stopReason = reason;
      killTree(child, platform);
      setTimeout(() => {
        finish(fail(reason));
      }, closeWaitMs).unref();
    }

    function handleLine(raw: string): void {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line.trim() === "") {
        return;
      }
      options.onLine?.(line);
      const parsed = parseStreamLine(line);
      switch (parsed.kind) {
        case "result":
          result = parsed.result;
          return;
        case "invalid":
          firstInvalid ??= parsed.error;
          return;
        case "init":
          options.onEvent?.({ kind: "init", sessionId: parsed.sessionId, model: parsed.model });
          return;
        case "text":
          options.onEvent?.({ kind: "text", text: parsed.text });
          return;
        case "other":
          options.onEvent?.({ kind: "other", type: parsed.type });
          return;
      }
    }

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdoutBuffer += chunk;
      let newline = stdoutBuffer.indexOf("\n");
      while (newline !== -1) {
        handleLine(stdoutBuffer.slice(0, newline));
        stdoutBuffer = stdoutBuffer.slice(newline + 1);
        newline = stdoutBuffer.indexOf("\n");
      }
    });
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-stderrLimit);
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(options.prompt, "utf8");

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (stopReason !== undefined) {
        return;
      }
      finish(error.code === "ENOENT"
        ? fail({ kind: "not-installed", searched: [claudePath] })
        : fail({ kind: "spawn-failed", message: error.message }));
    });

    child.on("close", (exitCode: number | null, signal: NodeJS.Signals | null) => {
      if (stopReason !== undefined) {
        finish(fail(stopReason));
        return;
      }
      handleLine(stdoutBuffer);
      stdoutBuffer = "";
      if (result !== undefined) {
        finish(result.isError
          ? fail({ kind: "claude-error", message: result.text, sessionId: result.sessionId, exitCode })
          : {
              ok: true,
              text: result.text,
              structured: result.structured,
              sessionId: result.sessionId,
              numTurns: result.numTurns,
              durationMs: result.durationMs,
              costUsd: result.costUsd,
              claudePath,
            });
        return;
      }
      if (exitCode !== 0) {
        finish(fail({ kind: "exited", exitCode, signal, stderr }));
        return;
      }
      finish(fail({
        kind: "bad-output",
        message: firstInvalid ?? "claude exited without a result line",
        stderr,
      }));
    });
  });
}
