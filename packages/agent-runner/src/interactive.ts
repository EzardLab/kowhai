import { dirname, win32 } from "node:path";
import { cmdLine } from "./command-line";
import { envValue, resolveCli, type CliName, type ResolveInput } from "./resolve-claude";
import { childEnv } from "./child-env";

export type InteractiveCommand =
  | {
      readonly found: true;
      readonly file: string;
      readonly args: readonly string[] | string;
      readonly env: Readonly<Record<string, string>>;
    }
  | { readonly found: false; readonly searched: readonly string[] };

export function interactiveCommand(name: CliName, input: ResolveInput): InteractiveCommand {
  const resolved = resolveCli(name, input);
  if (!resolved.found) {
    return resolved;
  }
  const folder = input.platform === "win32" ? win32.dirname(resolved.path) : dirname(resolved.path);
  const env = childEnv(input.env, input.platform, folder);
  if (resolved.viaCmd) {
    const shell = envValue(env, input.platform, "ComSpec") ?? "cmd.exe";
    return { found: true, file: shell, args: `/d /s /c ${cmdLine(resolved.path, [])}`, env };
  }
  return { found: true, file: resolved.path, args: [], env };
}
