import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { _electron as electron, expect, test } from "@playwright/test";
import { readJsonRpcReply, readJsonText, type JsonRpcReply } from "./boundaries/json-rpc";

const cliDir = resolve("../../tools/library-cli");

function startMcp(dataDir: string) {
  const child = spawn(process.execPath, ["--import", "tsx", join(cliDir, "src/index.ts"), "mcp", "--data-dir", dataDir], { cwd: cliDir, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout });
  const waiting = new Map<number, (reply: JsonRpcReply) => void>();
  lines.on("line", (line) => {
    const reply = readJsonRpcReply(line);
    const id = Number(reply.id);
    waiting.get(id)?.(reply);
    waiting.delete(id);
  });
  let next = 0;
  return {
    child,
    request(method: string, params?: Record<string, unknown>): Promise<JsonRpcReply> {
      next += 1;
      const id = next;
      return new Promise((done) => {
        waiting.set(id, done);
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) })}\n`);
      });
    },
    notify(method: string): void {
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
    },
  };
}

function toolText(reply: JsonRpcReply): unknown {
  const content: unknown = typeof reply.result === "object" && reply.result !== null ? Reflect.get(reply.result, "content") : undefined;
  const first: unknown = Array.isArray(content) ? content[0] : undefined;
  const text: unknown = typeof first === "object" && first !== null ? Reflect.get(first, "text") : undefined;
  return typeof text === "string" ? text : undefined;
}

test("Claude Code's MCP connection reads the open library and proposes folders that wait in 任務", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-library-mcp-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" } });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-root")).toBeVisible();
  const reactors = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Reactors" }));
  if (!reactors.ok) {
    throw new Error(reactors.message);
  }
  const mcp = startMcp(userDataDir);
  try {
    const hello = await mcp.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
    expect(hello.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "kowhai" } });
    mcp.notify("notifications/initialized");

    const tools = await mcp.request("tools/list");
    const listed: unknown = typeof tools.result === "object" && tools.result !== null ? Reflect.get(tools.result, "tools") : undefined;
    const names = Array.isArray(listed) ? listed.map((tool: unknown) => (typeof tool === "object" && tool !== null ? String(Reflect.get(tool, "name")) : "")) : [];
    expect(names).toContain("propose_folder_suggestions");
    expect(names.filter((name) => /accept|reject/u.test(name))).toEqual([]);

    const folders = await mcp.request("tools/call", { name: "list_folders", arguments: {} });
    expect(readJsonText(String(toolText(folders)))).toEqual([{ id: reactors.id, path: "Reactors", parentId: null, papers: 0 }]);

    const found = await mcp.request("tools/call", { name: "search_papers", arguments: { query: "reactor cores" } });
    const papers = readJsonText(String(toolText(found)));
    const paperId: unknown = Array.isArray(papers) && typeof papers[0] === "object" && papers[0] !== null ? Reflect.get(papers[0], "id") : undefined;
    expect(typeof paperId).toBe("string");

    const proposed = await mcp.request("tools/call", {
      name: "propose_folder_suggestions",
      arguments: { suggestions: [{ paperId, folderId: reactors.id, reason: "Proposed over MCP" }] },
    });
    expect(proposed.result).toMatchObject({ isError: false });

    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-folders").click();
    await expect(window.getByTestId("classify-reason")).toHaveText("Proposed over MCP");
    const pending = await mcp.request("tools/call", { name: "pending_folder_suggestions", arguments: {} });
    expect(String(toolText(pending))).toContain("Proposed over MCP");

    const deletion = await mcp.request("tools/call", {
      name: "propose_deletions",
      arguments: { deletions: [{ folderId: reactors.id, reason: "Deletion asked over MCP" }] },
    });
    expect(deletion.result).toMatchObject({ isError: false });
    const deletionRow = window.getByTestId("classify-suggestion").filter({ hasText: "Deletion asked over MCP" });
    await expect(deletionRow.getByTestId("classify-deletion")).toBeVisible();
    const stillThere = await mcp.request("tools/call", { name: "list_folders", arguments: {} });
    expect(String(toolText(stillThere))).toContain("Reactors");

    await app.close();
    const closed = await mcp.request("tools/call", { name: "list_folders", arguments: {} });
    expect(closed.result).toMatchObject({ isError: true });
    expect(String(toolText(closed))).toContain("Kowhai is not open");
  } finally {
    mcp.child.stdin.end();
    await app.close().catch(() => undefined);
  }
});
