import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import {
  readAppReply,
  readSocketInfo,
  type SocketInfo,
} from "./boundaries/app-messages.ts";

export const socketInfoFile = "agent-socket.json";
export const libraryLockFile = "library.lock";
const appName = "Kowhai";

export type AppCall =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly message: string };

export function defaultDataDir(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string,
): string {
  const chosen = env["KOWHAI_DATA_DIR"];
  if (chosen !== undefined && chosen !== "") {
    return chosen;
  }
  if (platform === "darwin") {
    return join(home, "Library", "Application Support", appName);
  }
  if (platform === "win32") {
    return join(env["APPDATA"] ?? join(home, "AppData", "Roaming"), appName);
  }
  const config = env["XDG_CONFIG_HOME"];
  return join(
    config !== undefined && config !== "" ? config : join(home, ".config"),
    appName,
  );
}

function errorCode(error: unknown): unknown {
  return error instanceof Error ? Reflect.get(error, "code") : undefined;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCode(error) === "EPERM";
  }
}

async function notOpenMessage(dataDir: string): Promise<string> {
  const lock = (await readOptional(join(dataDir, libraryLockFile)))?.trim();
  const pid =
    lock !== undefined && /^[1-9][0-9]*$/u.test(lock)
      ? Number(lock)
      : undefined;
  if (pid !== undefined && processIsAlive(pid)) {
    return `Kowhai (process ${String(pid)}) holds the library in ${dataDir} but is not answering yet. Wait for it to finish starting and try again.`;
  }
  return `Kowhai is not open for ${dataDir}. Open Kowhai and try again, or pass --data-dir with the folder Kowhai uses.`;
}

function exchange(
  info: SocketInfo,
  call: string,
  input: unknown,
): Promise<AppCall> {
  return new Promise((resolve) => {
    const id = randomUUID();
    const socket = connect(info.path);
    let buffer = "";
    let settled = false;
    const finish = (result: AppCall): void => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(result);
      }
    };
    socket.setEncoding("utf8");
    socket.on("connect", () => {
      socket.write(
        `${JSON.stringify({ id, token: info.token, call, ...(input === undefined ? {} : { input }) })}\n`,
      );
    });
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end < 0) {
        return;
      }
      const reply = readAppReply(buffer.slice(0, end));
      if (reply === undefined || reply.id !== id) {
        finish({
          ok: false,
          message: "Kowhai sent an answer this library-cli does not understand",
        });
      } else if (reply.ok) {
        finish({ ok: true, value: reply.value });
      } else {
        finish({
          ok: false,
          message: `Kowhai refused ${call} (${reply.code}): ${reply.message}`,
        });
      }
    });
    socket.on("error", (error) => {
      const code = errorCode(error);
      finish({
        ok: false,
        message:
          code === "ENOENT" || code === "ECONNREFUSED"
            ? "stale"
            : `Could not reach Kowhai: ${error.message}`,
      });
    });
    socket.on("close", () => {
      finish({
        ok: false,
        message: "Kowhai closed the connection without an answer",
      });
    });
  });
}

export async function callApp(
  dataDir: string,
  call: string,
  input?: unknown,
): Promise<AppCall> {
  const raw = await readOptional(join(dataDir, socketInfoFile));
  if (raw === undefined) {
    return { ok: false, message: await notOpenMessage(dataDir) };
  }
  const info = readSocketInfo(raw);
  if (info === undefined) {
    return {
      ok: false,
      message: `${join(dataDir, socketInfoFile)} is not a Kowhai socket file`,
    };
  }
  const result = await exchange(info, call, input);
  return !result.ok && result.message === "stale"
    ? { ok: false, message: await notOpenMessage(dataDir) }
    : result;
}
