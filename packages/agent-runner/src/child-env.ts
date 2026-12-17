import { envValue } from "./resolve-claude";

const apiKeys = new Set(["ANTHROPIC_API_KEY", "OPENAI_API_KEY"]);

export function childEnv(
  source: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform,
  claudeDir: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && !apiKeys.has(key.toUpperCase())) {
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
