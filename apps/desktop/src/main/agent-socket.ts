import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { chmod, rename, rm, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { readAgentRequest } from "./boundaries/agent-socket-message";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export const agentSocketFile = "agent-socket.json";
const socketName = "kowhai.sock";
const unixPathLimit = 100;
const maxLineLength = 1_000_000;
const badRequestMessage = "Each line must be one JSON request with id, token and call";

export type AgentCallStart = { readonly ok: false } | { readonly ok: true; readonly result: Promise<unknown> };

export interface AgentCall {
  readonly start: (input: unknown) => AgentCallStart;
}

export type AgentCalls = ReadonlyMap<string, AgentCall>;

export function agentCall<Input>(parse: (input: unknown) => Input | undefined, run: (input: Input) => unknown): AgentCall {
  return {
    start: (raw) => {
      const input = parse(raw);
      if (input === undefined) {
        return { ok: false };
      }
      return { ok: true, result: Promise.resolve().then(() => run(input)) };
    },
  };
}

export function libraryAgentCall<Input, Output>(host: LibraryHost, call: LibraryCall<Input, Output>): readonly [string, AgentCall] {
  return [call.channel, agentCall(call.parse, (input) => call.run(host, input))];
}

export function agentSocketPath(dataDir: string, platform: NodeJS.Platform, tempDir: string): string {
  const tag = createHash("sha256").update(dataDir).digest("hex").slice(0, 16);
  if (platform === "win32") {
    return `\\\\.\\pipe\\kowhai-${tag}`;
  }
  const inData = posix.join(dataDir, socketName);
  return Buffer.byteLength(inData) <= unixPathLimit ? inData : posix.join(tempDir, `kowhai-${tag}.sock`);
}

function sameToken(expected: Buffer, given: string): boolean {
  const offered = Buffer.from(given, "utf8");
  return offered.length === expected.length && timingSafeEqual(offered, expected);
}

function send(socket: Socket, reply: Record<string, unknown>): void {
  if (!socket.destroyed) {
    socket.write(`${JSON.stringify(reply)}\n`);
  }
}

function refuse(socket: Socket, id: string | null, code: string, message: string): void {
  send(socket, { id, ok: false, error: { code, message } });
  socket.end();
}

export interface AgentSocketOptions {
  readonly dataDir: string;
  readonly calls: AgentCalls;
  readonly pid: number;
  readonly platform?: NodeJS.Platform;
  readonly tempDir?: string;
}

export class AgentSocketServer {
  readonly #server: Server;
  readonly #path: string;
  readonly #infoPath: string;
  readonly #unix: boolean;
  readonly #sockets = new Set<Socket>();

  private constructor(server: Server, path: string, infoPath: string, unix: boolean) {
    this.#server = server;
    this.#path = path;
    this.#infoPath = infoPath;
    this.#unix = unix;
  }

  static async start(options: AgentSocketOptions): Promise<AgentSocketServer> {
    const platform = options.platform ?? process.platform;
    const unix = platform !== "win32";
    const path = agentSocketPath(options.dataDir, platform, options.tempDir ?? tmpdir());
    const token = randomBytes(32).toString("hex");
    const expected = Buffer.from(token, "utf8");
    const infoPath = join(options.dataDir, agentSocketFile);
    const server = createServer({ allowHalfOpen: false });
    const agentServer = new AgentSocketServer(server, path, infoPath, unix);
    server.on("connection", (socket) => {
      agentServer.#serve(socket, expected, options.calls);
    });
    if (unix) {
      await rm(path, { force: true });
    }
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(path, () => {
        server.off("error", reject);
        resolve();
      });
    });
    if (unix) {
      await chmod(path, 0o600);
    }
    const temporary = `${infoPath}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ path, token, pid: options.pid })}\n`, { mode: 0o600 });
    await rename(temporary, infoPath);
    return agentServer;
  }

  #serve(socket: Socket, expected: Buffer, calls: AgentCalls): void {
    this.#sockets.add(socket);
    socket.on("close", () => {
      this.#sockets.delete(socket);
    });
    socket.on("error", () => {
      socket.destroy();
    });
    socket.setEncoding("utf8");
    let buffer = "";
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end = buffer.indexOf("\n");
      while (end >= 0 && !socket.destroyed && socket.writable) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        this.#answer(socket, line, expected, calls);
        end = buffer.indexOf("\n");
      }
      if (buffer.length > maxLineLength) {
        refuse(socket, null, "bad-request", "A request line is too long");
      }
    });
  }

  #answer(socket: Socket, line: string, expected: Buffer, calls: AgentCalls): void {
    const read = readAgentRequest(line);
    if (!read.ok) {
      refuse(socket, read.id ?? null, "bad-request", badRequestMessage);
      return;
    }
    const { id, token, call, input } = read.request;
    if (!sameToken(expected, token)) {
      refuse(socket, id, "unauthorized", "Wrong or missing token");
      return;
    }
    const found = calls.get(call);
    if (found === undefined) {
      send(socket, { id, ok: false, error: { code: "unknown-call", message: `No call named ${call}` } });
      return;
    }
    const started = found.start(input);
    if (!started.ok) {
      send(socket, { id, ok: false, error: { code: "bad-input", message: `Unexpected input for ${call}` } });
      return;
    }
    started.result.then(
      (value) => {
        send(socket, { id, ok: true, value });
      },
      (error: unknown) => {
        send(socket, { id, ok: false, error: { code: "failed", message: error instanceof Error ? error.message : String(error) } });
      },
    );
  }

  async close(): Promise<void> {
    await rm(this.#infoPath, { force: true });
    for (const socket of this.#sockets) {
      socket.destroy();
    }
    await new Promise<void>((resolve) => {
      this.#server.close(() => {
        resolve();
      });
    });
    if (this.#unix) {
      await rm(this.#path, { force: true });
    }
  }
}
