import {
  argumentRecord,
  readMcpMessage,
  writeMcpMessage,
  type McpId,
} from "./boundaries/mcp-messages.ts";
import type { AppCall } from "./app-client.ts";
import { readChangesReply } from "./boundaries/app-messages.ts";
import {
  proposeSuggestions,
  runLibraryCommand,
  type CommandResult,
  type LibraryCommand,
} from "./library-commands.ts";

export const mcpProtocolVersions = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export interface McpDeps {
  readonly call: (call: string, input?: unknown) => Promise<AppCall>;
}

interface JsonSchema {
  readonly type: "object";
  readonly properties: Record<string, unknown>;
  readonly required?: readonly string[];
  readonly additionalProperties: boolean;
}

interface McpTool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly annotations: { readonly readOnlyHint: boolean };
}

const suggestionSchema = {
  type: "object",
  properties: {
    paperId: { type: "string", description: "A paper id from list_papers or search_papers." },
    folderId: { type: "string", description: "An existing folder id from list_folders." },
    newFolder: {
      type: "object",
      properties: {
        name: { type: "string" },
        parentId: { type: "string", description: "Folder id to create it under; leave out for a top-level folder." },
      },
      required: ["name"],
      additionalProperties: false,
    },
    reason: { type: "string", maxLength: 500, description: "One sentence a member reads when deciding." },
  },
  required: ["paperId", "reason"],
  additionalProperties: false,
} as const;

const maxReason = 500;
const maxDeletions = 500;

const deletionSchema = {
  type: "object",
  properties: {
    paperId: { type: "string", description: "A paper to delete, from list_papers or search_papers. Give this or folderId, not both." },
    folderId: { type: "string", description: "A folder to delete, from list_folders. Give this or paperId, not both." },
    reason: { type: "string", minLength: 1, maxLength: maxReason, description: "One sentence a member reads when deciding." },
  },
  required: ["reason"],
  additionalProperties: false,
} as const;

export const mcpTools: readonly McpTool[] = [
  {
    name: "list_papers",
    title: "List papers",
    description:
      "Lists the papers in the open Kowhai library with id, title, first author, year, DOI and folders. Give folderId for one folder, or unfiled: true for papers in no folder.",
    inputSchema: {
      type: "object",
      properties: {
        folderId: { type: "string" },
        unfiled: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_papers",
    title: "Search papers",
    description: "Finds papers whose title, authors, year, DOI or abstract contain every word of the query.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_folders",
    title: "List folders",
    description: "Lists the library's folders with id, full path, parent id and paper count.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "pending_folder_suggestions",
    title: "Pending folder suggestions",
    description: "Lists folder suggestions that still wait for a member to accept or reject them in Kowhai.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "propose_folder_suggestions",
    title: "Propose folder suggestions",
    description:
      "Suggests a folder for each paper, with a reason. Nothing is filed: the suggestions wait in Kowhai under 任務, 資料夾變更, until a member accepts or rejects them. Use folderId for an existing folder, or newFolder only with allowNewFolders: true. At most 500 suggestions per call.",
    inputSchema: {
      type: "object",
      properties: {
        suggestions: { type: "array", items: suggestionSchema, minItems: 1, maxItems: 500 },
        allowNewFolders: { type: "boolean" },
      },
      required: ["suggestions"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "propose_deletions",
    title: "Propose deletions",
    description:
      "Asks a member to delete papers or folders, each with a reason. Nothing is deleted: the requests wait in Kowhai under 任務, 資料夾變更, until a member accepts or rejects them. Deleting a paper removes it from the library with its highlights, notes and claims. Deleting a folder removes the folders inside it too; its papers stay in the library. Each item has paperId or folderId, and a reason. At most 500 per call.",
    inputSchema: {
      type: "object",
      properties: {
        deletions: { type: "array", items: deletionSchema, minItems: 1, maxItems: maxDeletions },
      },
      required: ["deletions"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
];

const instructions =
  "Reads the Kowhai paper library that is open on this computer, proposes folders for papers and asks to delete papers or folders. Proposals only wait for a member's decision in the app; no tool accepts or rejects them. Kowhai must be open.";

type ToolRun =
  | { readonly ok: true; readonly run: () => Promise<CommandResult> }
  | { readonly ok: false; readonly message: string };

function optionalString(args: Record<string, unknown>, key: string): string | undefined | null {
  const value = args[key];
  return value === undefined ? undefined : typeof value === "string" && value !== "" ? value : null;
}

function command(deps: McpDeps, kind: LibraryCommand): () => Promise<CommandResult> {
  return () =>
    runLibraryCommand(
      { command: kind, json: true, dataDir: undefined },
      {
        call: deps.call,
        readText: () => Promise.reject(new Error("The MCP server reads no files")),
      },
    );
}

type Deletion =
  | { readonly kind: "delete-paper"; readonly paperId: string; readonly reason: string }
  | { readonly kind: "delete-folder"; readonly folderId: string; readonly reason: string };

const deletionHelp =
  "propose_deletions needs 1 to 500 deletions, each with either paperId or folderId (not both) and a reason of 1 to 500 characters";

function readDeletion(value: unknown): Deletion | undefined {
  const item = argumentRecord(value);
  if (item === undefined || Object.keys(item).some((key) => key !== "paperId" && key !== "folderId" && key !== "reason")) {
    return undefined;
  }
  const paperId = optionalString(item, "paperId");
  const folderId = optionalString(item, "folderId");
  const reason = item["reason"];
  if (typeof reason !== "string" || reason.trim() === "" || reason.length > maxReason || paperId === null || folderId === null) {
    return undefined;
  }
  if (paperId !== undefined && folderId === undefined) {
    return { kind: "delete-paper", paperId, reason };
  }
  return folderId !== undefined && paperId === undefined ? { kind: "delete-folder", folderId, reason } : undefined;
}

function readDeletions(value: unknown): readonly Deletion[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxDeletions) {
    return undefined;
  }
  const deletions = value.map(readDeletion).filter((deletion) => deletion !== undefined);
  return deletions.length === value.length ? deletions : undefined;
}

async function proposeDeletions(deletions: readonly Deletion[], deps: McpDeps): Promise<CommandResult> {
  const answer = await deps.call("folders:propose", { changes: deletions });
  if (!answer.ok) {
    return { ok: false, text: answer.message };
  }
  const reply = readChangesReply(answer.value);
  if (reply === undefined) {
    return { ok: false, text: "Kowhai sent an answer this tool does not understand" };
  }
  if (!reply.ok) {
    return { ok: false, text: reply.message };
  }
  return { ok: reply.proposed > 0, text: JSON.stringify({ proposed: reply.proposed, skipped: reply.skipped }) };
}

function toolRun(name: string, args: Record<string, unknown>, deps: McpDeps): ToolRun {
  if (name === "list_papers") {
    const folderId = optionalString(args, "folderId");
    const unfiled = args["unfiled"];
    if (folderId === null || (unfiled !== undefined && typeof unfiled !== "boolean")) {
      return { ok: false, message: "list_papers takes an optional folderId string and an optional unfiled boolean" };
    }
    return {
      ok: true,
      run: command(deps, {
        kind: "papers-list",
        unfiled: unfiled === true,
        ...(folderId === undefined ? {} : { folderId }),
      }),
    };
  }
  if (name === "search_papers") {
    const query = optionalString(args, "query");
    if (query === undefined || query === null || query.trim() === "") {
      return { ok: false, message: "search_papers needs a query" };
    }
    return { ok: true, run: command(deps, { kind: "papers-search", query }) };
  }
  if (name === "list_folders") {
    return { ok: true, run: command(deps, { kind: "folders-list" }) };
  }
  if (name === "pending_folder_suggestions") {
    return { ok: true, run: command(deps, { kind: "classify-pending" }) };
  }
  if (name === "propose_folder_suggestions") {
    const suggestions = args["suggestions"];
    const allow = args["allowNewFolders"];
    if (!Array.isArray(suggestions) || suggestions.length === 0 || (allow !== undefined && typeof allow !== "boolean")) {
      return { ok: false, message: "propose_folder_suggestions needs a non-empty suggestions array and an optional allowNewFolders boolean" };
    }
    return {
      ok: true,
      run: () =>
        proposeSuggestions(
          suggestions,
          allow === true,
          true,
          deps.call,
          "Each suggestion needs paperId, reason (at most 500 characters) and either folderId or, with allowNewFolders: true, newFolder: {name, parentId?}. At most 500 suggestions per call.",
        ),
    };
  }
  if (name === "propose_deletions") {
    const deletions = readDeletions(args["deletions"]);
    return deletions === undefined ? { ok: false, message: deletionHelp } : { ok: true, run: () => proposeDeletions(deletions, deps) };
  }
  return { ok: false, message: `Unknown tool ${name}` };
}

function result(id: McpId, value: unknown): string {
  return writeMcpMessage({ jsonrpc: "2.0", id, result: value });
}

function failure(id: McpId | null, code: number, message: string): string {
  return writeMcpMessage({ jsonrpc: "2.0", id, error: { code, message } });
}

function initialize(id: McpId, params: Record<string, unknown>): string {
  const asked = params["protocolVersion"];
  const protocolVersion = mcpProtocolVersions.find((version) => version === asked) ?? mcpProtocolVersions[0];
  return result(id, {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: "kowhai", title: "Kowhai library", version: "0.1.0" },
    instructions,
  });
}

async function callTool(id: McpId, params: Record<string, unknown>, deps: McpDeps): Promise<string> {
  const name = params["name"];
  const args = argumentRecord(params["arguments"]);
  if (typeof name !== "string" || args === undefined) {
    return failure(id, -32602, "tools/call needs a tool name and an arguments object");
  }
  const tool = toolRun(name, args, deps);
  if (!tool.ok) {
    return failure(id, -32602, tool.message);
  }
  const outcome = await tool.run();
  return result(id, {
    content: [{ type: "text", text: outcome.text }],
    isError: !outcome.ok,
  });
}

export async function handleMcpLine(line: string, deps: McpDeps): Promise<string | undefined> {
  if (line.trim() === "") {
    return undefined;
  }
  const message = readMcpMessage(line);
  if (message.kind === "unreadable") {
    return failure(null, -32700, "Parse error");
  }
  if (message.kind === "invalid") {
    return failure(message.id, -32600, "Invalid request");
  }
  if (message.kind === "notification") {
    return undefined;
  }
  const { id, method, params } = message;
  if (method === "initialize") {
    return initialize(id, params);
  }
  if (method === "ping") {
    return result(id, {});
  }
  if (method === "tools/list") {
    return result(id, { tools: mcpTools });
  }
  if (method === "tools/call") {
    return callTool(id, params, deps);
  }
  return failure(id, -32601, `Method not found: ${method}`);
}
