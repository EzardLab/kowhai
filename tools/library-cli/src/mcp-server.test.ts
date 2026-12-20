import { describe, expect, it } from "vitest";
import type { AppCall } from "./app-client.ts";
import { readJson } from "./boundaries/app-messages.ts";
import { handleMcpLine, mcpProtocolVersions, mcpTools } from "./mcp-server.ts";

const library = {
  papers: [
    {
      id: "p1",
      csl: {
        title: "Digital twins for reactor cores",
        author: [{ family: "Lin", given: "Mei" }],
        issued: { "date-parts": [[2025]] },
      },
    },
    {
      id: "p2",
      csl: { title: "Coolant flow", author: [{ family: "Chen" }] },
    },
  ],
  collections: [{ id: "f1", name: "Reactors", paperIds: ["p1"] }],
};

function fakeApp(answers: Record<string, unknown>) {
  const calls: { call: string; input: unknown }[] = [];
  return {
    calls,
    call: (call: string, input?: unknown): Promise<AppCall> => {
      calls.push({ call, input });
      return Promise.resolve(
        call in answers
          ? { ok: true, value: answers[call] }
          : { ok: false, message: "Kowhai is not open for /tmp/x." },
      );
    },
  };
}

function toolText(reply: unknown): string {
  const result: unknown = typeof reply === "object" && reply !== null ? Reflect.get(reply, "result") : undefined;
  const content: unknown = typeof result === "object" && result !== null ? Reflect.get(result, "content") : undefined;
  const first: unknown = Array.isArray(content) ? content[0] : undefined;
  const text: unknown = typeof first === "object" && first !== null ? Reflect.get(first, "text") : undefined;
  return typeof text === "string" ? text : "";
}

async function send(line: unknown, app = fakeApp({})): Promise<unknown> {
  const reply = await handleMcpLine(JSON.stringify(line), { call: app.call });
  return reply === undefined ? undefined : readJson(reply);
}

describe("library-cli mcp", () => {
  it("answers initialize with the version the client asked for when it knows it, and its own newest otherwise", async () => {
    expect(
      await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "2" } } }),
    ).toMatchObject({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "kowhai" } } });
    expect(
      await send({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }),
    ).toMatchObject({ result: { protocolVersion: mcpProtocolVersions[0] } });
  });

  it("stays quiet on notifications and answers ping", async () => {
    expect(await send({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
    expect(await send({ jsonrpc: "2.0", id: "a", method: "ping" })).toEqual({ jsonrpc: "2.0", id: "a", result: {} });
  });

  it("lists reading and proposing tools and no tool that accepts or rejects", async () => {
    const reply = await send({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const names = mcpTools.map((tool) => tool.name);
    expect(reply).toMatchObject({ id: 3, result: { tools: names.map((name) => ({ name })) } });
    expect(names).toEqual(["list_papers", "search_papers", "list_folders", "pending_folder_suggestions", "propose_folder_suggestions", "propose_deletions"]);
    expect(names.some((name) => /accept|reject|verify/u.test(name))).toBe(false);
    for (const tool of mcpTools) {
      expect(tool.inputSchema.type).toBe("object");
    }
  });

  it("runs a reading tool through the open app and returns JSON text", async () => {
    const app = fakeApp({ "library:list-papers": library });
    const reply = await send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_papers", arguments: { unfiled: true } } }, app);
    expect(app.calls).toEqual([{ call: "library:list-papers", input: undefined }]);
    expect(reply).toMatchObject({ id: 4, result: { isError: false, content: [{ type: "text" }] } });
    const result: unknown = typeof reply === "object" && reply !== null ? Reflect.get(reply, "result") : undefined;
    const content: unknown = typeof result === "object" && result !== null ? Reflect.get(result, "content") : undefined;
    const first: unknown = Array.isArray(content) ? content[0] : undefined;
    const text: unknown = typeof first === "object" && first !== null ? Reflect.get(first, "text") : undefined;
    expect(readJson(typeof text === "string" ? text : "")).toEqual([{ id: "p2", title: "Coolant flow", firstAuthor: "Chen", year: null, doi: null, folders: [] }]);
    const search = await send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "search_papers", arguments: { query: "reactor" } } }, app);
    expect(JSON.stringify(search)).toContain("p1");
    expect(JSON.stringify(search)).not.toContain("Coolant");
  });

  it("passes proposals straight to classify:propose and reports how many wait for a member", async () => {
    const app = fakeApp({ "classify:propose": { ok: true, jobId: "j1", proposed: [{ id: "s1", paperId: "p2" }], skipped: [] } });
    const suggestions = [{ paperId: "p2", newFolder: { name: "Thermal hydraulics" }, reason: "coolant flow" }];
    const reply = await send(
      { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "propose_folder_suggestions", arguments: { suggestions, allowNewFolders: true } } },
      app,
    );
    expect(app.calls).toEqual([{ call: "classify:propose", input: { suggestions, allowNewFolders: true } }]);
    expect(reply).toMatchObject({ id: 6, result: { isError: false } });
    expect(JSON.stringify(reply)).toContain("s1");
  });

  it("asks folders:propose to delete papers and folders and reports what waits and what was left out", async () => {
    const app = fakeApp({ "folders:propose": { ok: true, proposed: 2, skipped: [{ index: 2, reason: "collection-not-found" }] } });
    const deletions = [
      { paperId: "p2", reason: "Duplicate of p1" },
      { folderId: "f1", reason: "Empty" },
      { folderId: "gone", reason: "Old" },
    ];
    const reply = await send({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "propose_deletions", arguments: { deletions } } }, app);
    expect(app.calls).toEqual([
      {
        call: "folders:propose",
        input: {
          changes: [
            { kind: "delete-paper", paperId: "p2", reason: "Duplicate of p1" },
            { kind: "delete-folder", folderId: "f1", reason: "Empty" },
            { kind: "delete-folder", folderId: "gone", reason: "Old" },
          ],
        },
      },
    ]);
    expect(reply).toMatchObject({ id: 12, result: { isError: false } });
    expect(readJson(toolText(reply))).toEqual({ proposed: 2, skipped: [{ index: 2, reason: "collection-not-found" }] });
  });

  it("refuses a deletion that names both or neither of a paper and a folder, or has no reason, and sends nothing", async () => {
    const app = fakeApp({ "folders:propose": { ok: true, proposed: 1, skipped: [] } });
    const bad = [
      [],
      [{ paperId: "p1", folderId: "f1", reason: "r" }],
      [{ reason: "r" }],
      [{ paperId: "p1" }],
      [{ paperId: "p1", reason: "" }],
      [{ paperId: "p1", reason: "r".repeat(501) }],
      ["p1"],
    ];
    for (const deletions of bad) {
      expect(await send({ jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "propose_deletions", arguments: { deletions } } }, app)).toMatchObject({ error: { code: -32602 } });
    }
    expect(app.calls).toEqual([]);
  });

  it("reports nothing stored as a tool error", async () => {
    const app = fakeApp({ "folders:propose": { ok: true, proposed: 0, skipped: [{ index: 0, reason: "paper-not-found" }] } });
    const reply = await send({ jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "propose_deletions", arguments: { deletions: [{ paperId: "x", reason: "r" }] } } }, app);
    expect(reply).toMatchObject({ id: 14, result: { isError: true } });
    expect(toolText(reply)).toContain("paper-not-found");
  });

  it("reports a closed app or bad arguments as a tool error the agent can read", async () => {
    const closed = await send({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "list_folders", arguments: {} } });
    expect(closed).toMatchObject({ id: 7, result: { isError: true, content: [{ type: "text", text: "Kowhai is not open for /tmp/x." }] } });
    const missing = await send({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "search_papers", arguments: {} } });
    expect(missing).toMatchObject({ id: 8, error: { code: -32602 } });
    const unknown = await send({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "accept_folder_suggestion", arguments: {} } });
    expect(unknown).toMatchObject({ id: 9, error: { code: -32602 } });
  });

  it("answers JSON-RPC errors for unreadable lines and unknown methods", async () => {
    const parse = await handleMcpLine("{not json", { call: fakeApp({}).call });
    expect(readJson(parse ?? "")).toMatchObject({ jsonrpc: "2.0", id: null, error: { code: -32700 } });
    expect(await send({ jsonrpc: "2.0", id: 10, method: "resources/list" })).toMatchObject({ id: 10, error: { code: -32601 } });
    expect(await send({ jsonrpc: "2.0", id: 11 })).toMatchObject({ id: 11, error: { code: -32600 } });
    expect(await handleMcpLine("   ", { call: fakeApp({}).call })).toBeUndefined();
  });
});
