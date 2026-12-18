import { readFile } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { readAgentReply, readAgentSocketInfo, type AgentReply } from "../src/main/boundaries/agent-socket-message";

export function ask(path: string, request: Record<string, unknown>): Promise<AgentReply> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end >= 0) {
        socket.destroy();
        resolve(readAgentReply(buffer.slice(0, end)));
      }
    });
    socket.on("error", reject);
    socket.write(`${JSON.stringify(request)}\n`);
  });
}

export async function askApp(userDataDir: string, call: string, input?: unknown): Promise<AgentReply> {
  const info = readAgentSocketInfo(await readFile(join(userDataDir, "agent-socket.json"), "utf8"));
  return ask(info.path, { id: "e2e", token: info.token, call, ...(input === undefined ? {} : { input }) });
}
