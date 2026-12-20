import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";

export interface CloudServer {
  readonly baseUrl: string;
  readonly token: string;
  stop(): Promise<void>;
}

export async function startCloudServer(from: string): Promise<CloudServer> {
  const script = createRequire(join(from, "local-cloud.ts")).resolve("@kowhai/sync-worker/local-cloud-server");
  const child = spawn(process.execPath, [script], { stdio: ["pipe", "pipe", "inherit"] });
  const exited = new Promise<void>((done) => {
    child.once("exit", () => {
      done();
    });
  });
  const lines = createInterface({ input: child.stdout });
  const first = await new Promise<string>((done, fail) => {
    lines.once("line", done);
    child.once("exit", (code) => {
      fail(new Error(`The local Kowhai cloud stopped before it was ready (exit ${String(code)})`));
    });
  });
  lines.close();
  const [baseUrl = "", token = ""] = first.split(" ");
  return {
    baseUrl,
    token,
    stop: async () => {
      child.stdin.end();
      await exited;
    },
  };
}
