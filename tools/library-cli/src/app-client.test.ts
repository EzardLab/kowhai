import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { callApp, defaultDataDir } from "./app-client.ts";
import { readJson } from "./boundaries/app-messages.ts";

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
        }),
    ),
  );
});

function socketPath(dir: string): string {
  return process.platform === "win32"
    ? `\\\\.\\pipe\\kowhai-cli-test-${randomUUID()}`
    : join(dir, "s.sock");
}

async function fakeApp(
  dir: string,
  answer: (request: Record<string, unknown>) => Record<string, unknown>,
): Promise<string> {
  const path = socketPath(dir);
  const server = createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end >= 0) {
        const request = readJson(buffer.slice(0, end));
        const fields =
          typeof request === "object" && request !== null
            ? Object.fromEntries(Object.entries(request))
            : {};
        socket.write(`${JSON.stringify(answer(fields))}\n`);
      }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(path, resolve));
  await writeFile(
    join(dir, "agent-socket.json"),
    JSON.stringify({ path, token: "secret", pid: process.pid }),
  );
  return path;
}

describe("library-cli app client", () => {
  it("finds Kowhai's data folder on each system, or the one KOWHAI_DATA_DIR names", () => {
    expect(defaultDataDir("darwin", {}, "/Users/ezard")).toBe(
      join("/Users/ezard", "Library", "Application Support", "Kowhai"),
    );
    expect(
      defaultDataDir(
        "win32",
        { APPDATA: "C:\\Users\\e\\AppData\\Roaming" },
        "C:\\Users\\e",
      ),
    ).toBe(join("C:\\Users\\e\\AppData\\Roaming", "Kowhai"));
    expect(defaultDataDir("linux", {}, "/home/e")).toBe(
      join("/home/e", ".config", "Kowhai"),
    );
    expect(
      defaultDataDir("linux", { XDG_CONFIG_HOME: "/cfg" }, "/home/e"),
    ).toBe(join("/cfg", "Kowhai"));
    expect(
      defaultDataDir("linux", { KOWHAI_DATA_DIR: "/data" }, "/home/e"),
    ).toBe("/data");
  });

  it("sends the token and the call, and returns the app's value", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-cli-"));
    const seen: Record<string, unknown>[] = [];
    await fakeApp(dir, (request) => {
      seen.push(request);
      return { id: request["id"], ok: true, value: { papers: [] } };
    });
    expect(await callApp(dir, "library:list-papers")).toEqual({
      ok: true,
      value: { papers: [] },
    });
    expect(seen[0]).toMatchObject({
      token: "secret",
      call: "library:list-papers",
    });
    expect(seen[0]).not.toHaveProperty("input");
  });

  it("reports the app's refusal with its code", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-cli-"));
    await fakeApp(dir, (request) => ({
      id: request["id"],
      ok: false,
      error: { code: "unknown-call", message: "No call named classify:accept" },
    }));
    expect(await callApp(dir, "classify:accept", "s1")).toEqual({
      ok: false,
      message:
        "Kowhai refused classify:accept (unknown-call): No call named classify:accept",
    });
  });

  it("says Kowhai is not open when there is no socket file or the socket is gone", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-cli-"));
    const none = await callApp(dir, "library:list-papers");
    expect(none.ok).toBe(false);
    expect(!none.ok && none.message).toContain("Kowhai is not open");
    await writeFile(
      join(dir, "agent-socket.json"),
      JSON.stringify({ path: socketPath(dir), token: "t", pid: 1 }),
    );
    const stale = await callApp(dir, "library:list-papers");
    expect(!stale.ok && stale.message).toContain("Kowhai is not open");
  });

  it("says Kowhai is still starting when a live process holds the lock but no socket file exists yet", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-cli-"));
    await writeFile(join(dir, "library.lock"), `${String(process.pid)}\n`);
    const starting = await callApp(dir, "library:list-papers");
    expect(!starting.ok && starting.message).toContain("not answering yet");
  });
});
