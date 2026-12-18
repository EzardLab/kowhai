import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { handleMcpLine, type McpDeps } from "./mcp-server.ts";

export async function serveMcp(
  input: Readable,
  write: (line: string) => void,
  deps: McpDeps,
): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  for await (const line of lines) {
    const reply = await handleMcpLine(line, deps);
    if (reply !== undefined) {
      write(`${reply}\n`);
    }
  }
}
