import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import ts from "typescript";

export interface CloudLimits {
  readonly maxStoredBytes?: number;
  readonly maxWritesPerMonth?: number;
  readonly maxFileBytes?: number;
}

export interface LocalCloud {
  readonly baseUrl: string;
  readonly token: string;
  readonly fetch: typeof fetch;
  readonly requests: string[];
  dispose(): Promise<void>;
}

const workerPath = fileURLToPath(new URL("../worker/index.ts", import.meta.url));

export async function workerScript(): Promise<string> {
  const source = await readFile(workerPath, "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
}

export async function startLocalCloud(limits: CloudLimits = {}): Promise<LocalCloud> {
  const token = "local-cloud-test-token";
  const bindings: Record<string, string> = { SYNC_TOKEN: token };
  if (limits.maxStoredBytes !== undefined) {
    bindings["MAX_STORED_BYTES"] = String(limits.maxStoredBytes);
  }
  if (limits.maxWritesPerMonth !== undefined) {
    bindings["MAX_WRITES_PER_MONTH"] = String(limits.maxWritesPerMonth);
  }
  if (limits.maxFileBytes !== undefined) {
    bindings["MAX_FILE_BYTES"] = String(limits.maxFileBytes);
  }
  const cloud = new Miniflare(convertV4MiniflareOptions({
    modules: [{ type: "ESModule", path: workerPath.replace(/\.ts$/, ".js"), contents: await workerScript() }],
    modulesRoot: dirname(workerPath),
    compatibilityDate: "2026-12-01",
    durableObjects: {
      LIBRARY: { className: "LibraryIndex", useSQLite: true },
      USAGE: { className: "AccountUsage", useSQLite: true },
    },
    r2Buckets: ["FILES"],
    bindings,
  }));
  const ready = await cloud.ready;
  const baseUrl = ready.href;
  const requests: string[] = [];
  const recording: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
    return fetch(input, init);
  };
  return { baseUrl, token, fetch: recording, requests, dispose: () => cloud.dispose() };
}
