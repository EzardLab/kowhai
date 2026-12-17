import { posix, win32 } from "node:path";

export type CliName = "claude" | "codex";

export interface ResolveInput {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homeDir: string;
  readonly explicitPath: string | undefined;
  readonly isFile: (path: string) => boolean;
}

export type Resolved =
  | { readonly found: true; readonly path: string; readonly viaCmd: boolean }
  | { readonly found: false; readonly searched: readonly string[] };

export function envValue(env: ResolveInput["env"], platform: NodeJS.Platform, name: string): string | undefined {
  if (platform !== "win32") {
    return env[name];
  }
  const key = Object.keys(env).find((each) => each.toUpperCase() === name.toUpperCase());
  return key === undefined ? undefined : env[key];
}

function fallbackDirs(name: CliName, input: ResolveInput): string[] {
  const path = input.platform === "win32" ? win32 : posix;
  if (input.platform === "win32") {
    const appData = envValue(input.env, input.platform, "APPDATA");
    return [
      path.join(input.homeDir, ".local", "bin"),
      ...(appData === undefined ? [] : [path.join(appData, "npm")]),
    ];
  }
  return [
    path.join(input.homeDir, ".local", "bin"),
    ...(name === "claude" ? [path.join(input.homeDir, ".claude", "local")] : []),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ];
}

function candidateNames(name: CliName, input: ResolveInput): string[] {
  if (input.platform !== "win32") {
    return [name];
  }
  const pathExt = envValue(input.env, input.platform, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD";
  const allowed = new Set([".exe", ".cmd", ".bat", ".com"]);
  return pathExt
    .split(";")
    .map((ext) => ext.trim().toLowerCase())
    .filter((ext) => allowed.has(ext))
    .map((ext) => `${name}${ext}`);
}

function isCmdScript(path: string): boolean {
  return /\.(cmd|bat)$/i.test(path);
}

export function resolveClaude(input: ResolveInput): Resolved {
  return resolveCli("claude", input);
}

export function resolveCli(name: CliName, input: ResolveInput): Resolved {
  if (input.explicitPath !== undefined) {
    return input.isFile(input.explicitPath)
      ? { found: true, path: input.explicitPath, viaCmd: input.platform === "win32" && isCmdScript(input.explicitPath) }
      : { found: false, searched: [input.explicitPath] };
  }
  const path = input.platform === "win32" ? win32 : posix;
  const separator = input.platform === "win32" ? ";" : ":";
  const pathDirs = (envValue(input.env, input.platform, "PATH") ?? "")
    .split(separator)
    .map((dir) => dir.trim().replace(/^"(.*)"$/, "$1"))
    .filter((dir) => dir !== "");
  const dirs = [...new Set([...pathDirs, ...fallbackDirs(name, input)])];
  const searched: string[] = [];
  for (const dir of dirs) {
    for (const fileName of candidateNames(name, input)) {
      const candidate = path.join(dir, fileName);
      searched.push(candidate);
      if (input.isFile(candidate)) {
        return { found: true, path: candidate, viaCmd: input.platform === "win32" && isCmdScript(candidate) };
      }
    }
  }
  return { found: false, searched };
}
