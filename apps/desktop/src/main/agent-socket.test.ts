import { mkdtemp, readFile, stat } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readAgentReply, readAgentSocketInfo, type AgentReply, type AgentSocketInfo } from "./boundaries/agent-socket-message";
import { agentCall, agentSocketFile, agentSocketPath, AgentSocketServer, type AgentCalls } from "./agent-socket";

const servers: AgentSocketServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "kowhai-sock-"));
}

async function info(dataDir: string): Promise<AgentSocketInfo> {
  return readAgentSocketInfo(await readFile(join(dataDir, agentSocketFile), "utf8"));
}

function ask(path: string, lines: readonly string[], untilClose = false): Promise<{ readonly replies: readonly AgentReply[]; readonly closed: boolean }> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let buffer = "";
    const replies: AgentReply[] = [];
    const finish = (closed: boolean) => {
      socket.destroy();
      resolve({ replies, closed });
    };
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end = buffer.indexOf("\n");
      while (end >= 0) {
        replies.push(readAgentReply(buffer.slice(0, end)));
        buffer = buffer.slice(end + 1);
        end = buffer.indexOf("\n");
      }
      if (!untilClose && replies.length === lines.length) {
        finish(false);
      }
    });
    socket.on("close", () => {
      finish(true);
    });
    socket.on("error", reject);
    socket.write(lines.map((line) => `${line}\n`).join(""));
  });
}

const calls: AgentCalls = new Map([
  ["test:echo", agentCall((input) => (typeof input === "string" ? input : undefined), (input) => `echo ${input}`)],
  ["test:fail", agentCall(() => true, () => Promise.reject(new Error("it broke")))],
]);

async function started(dataDir: string): Promise<AgentSocketServer> {
  const server = await AgentSocketServer.start({ dataDir, calls, pid: 4242 });
  servers.push(server);
  return server;
}

describe("agent socket path", () => {
  it("uses a named pipe on Windows, keyed by the data folder", () => {
    const one = agentSocketPath("C:\\Users\\a\\AppData\\Roaming\\Kowhai", "win32", "C:\\Temp");
    expect(one).toMatch(/^\\\\\.\\pipe\\kowhai-[0-9a-f]{16}$/u);
    expect(agentSocketPath("C:\\Users\\b\\AppData\\Roaming\\Kowhai", "win32", "C:\\Temp")).not.toBe(one);
  });

  it("sits in the data folder, or in the temp folder when that path would be too long", () => {
    expect(agentSocketPath("/home/a/.config/Kowhai", "linux", "/tmp")).toBe("/home/a/.config/Kowhai/kowhai.sock");
    const long = `/home/a/${"x".repeat(120)}`;
    expect(agentSocketPath(long, "darwin", "/var/folders/t")).toMatch(/^\/var\/folders\/t\/kowhai-[0-9a-f]{16}\.sock$/u);
  });
});

describe("agent socket server", () => {
  it("writes a token file only its owner can read, and answers a call that carries the token", async () => {
    const dataDir = await tempDir();
    await started(dataDir);
    const { path, token, pid } = await info(dataDir);
    expect(pid).toBe(4242);
    expect(token).toMatch(/^[0-9a-f]{64}$/u);
    if (process.platform !== "win32") {
      expect((await stat(join(dataDir, agentSocketFile))).mode & 0o777).toBe(0o600);
      expect((await stat(path)).mode & 0o077).toBe(0);
    }
    const { replies } = await ask(path, [JSON.stringify({ id: "1", token, call: "test:echo", input: "hi" })]);
    expect(replies).toEqual([{ id: "1", ok: true, value: "echo hi" }]);
  });

  it("refuses a call with a missing or wrong token and hangs up", async () => {
    const dataDir = await tempDir();
    await started(dataDir);
    const { path, token } = await info(dataDir);
    const wrong = await ask(path, [JSON.stringify({ id: "1", token: token.replace(/^./u, token.startsWith("a") ? "b" : "a"), call: "test:echo", input: "hi" })], true);
    expect(wrong.replies).toEqual([{ id: "1", ok: false, error: { code: "unauthorized", message: "Wrong or missing token" } }]);
    expect(wrong.closed).toBe(true);
    const missing = await ask(path, [JSON.stringify({ id: "2", call: "test:echo", input: "hi" })], true);
    expect(missing.replies[0]?.error?.code).toBe("bad-request");
    expect(missing.closed).toBe(true);
  });

  it("names unknown calls, bad input and failures without stopping", async () => {
    const dataDir = await tempDir();
    await started(dataDir);
    const { path, token } = await info(dataDir);
    const { replies, closed } = await ask(path, [
      JSON.stringify({ id: "1", token, call: "test:nope" }),
      JSON.stringify({ id: "2", token, call: "test:echo", input: 3 }),
      JSON.stringify({ id: "3", token, call: "test:fail" }),
      JSON.stringify({ id: "4", token, call: "test:echo", input: "still here" }),
    ]);
    expect(closed).toBe(false);
    const byId = [...replies].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    expect(byId.map((item) => item.error?.code ?? item.value)).toEqual(["unknown-call", "bad-input", "failed", "echo still here"]);
    expect(byId[2]?.error?.message).toBe("it broke");
  });

  it("hangs up on a line that is not a request", async () => {
    const dataDir = await tempDir();
    await started(dataDir);
    const { path } = await info(dataDir);
    const { replies, closed } = await ask(path, ["not json"], true);
    expect(replies).toEqual([{ id: null, ok: false, error: { code: "bad-request", message: "Each line must be one JSON request with id, token and call" } }]);
    expect(closed).toBe(true);
  });

  it("removes its token file when it closes, and a new start gets a new token", async () => {
    const dataDir = await tempDir();
    const server = await started(dataDir);
    const first = await info(dataDir);
    await server.close();
    await expect(stat(join(dataDir, agentSocketFile))).rejects.toThrow();
    await started(dataDir);
    const second = await info(dataDir);
    expect(second.token).not.toBe(first.token);
    const { replies } = await ask(second.path, [JSON.stringify({ id: "1", token: second.token, call: "test:echo", input: "again" })]);
    expect(replies[0]?.value).toBe("echo again");
  });
});
