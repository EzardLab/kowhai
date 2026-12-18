export type McpId = string | number;

export type McpMessage =
  | {
      readonly kind: "request";
      readonly id: McpId;
      readonly method: string;
      readonly params: Record<string, unknown>;
    }
  | {
      readonly kind: "notification";
      readonly method: string;
    }
  | { readonly kind: "unreadable" }
  | { readonly kind: "invalid"; readonly id: McpId | null };

function isId(value: unknown): value is McpId {
  return typeof value === "string" || (typeof value === "number" && Number.isInteger(value));
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function readMcpMessage(line: string): McpMessage {
  let body: unknown;
  try {
    body = JSON.parse(line);
  } catch {
    return { kind: "unreadable" };
  }
  const message = recordOf(body);
  if (message === undefined) {
    return { kind: "invalid", id: null };
  }
  const id: unknown = message["id"];
  const method: unknown = message["method"];
  const params: unknown = message["params"];
  const hasId = isId(id);
  if (message["jsonrpc"] !== "2.0" || typeof method !== "string" || (params !== undefined && recordOf(params) === undefined)) {
    return { kind: "invalid", id: hasId ? id : null };
  }
  if (!("id" in message)) {
    return { kind: "notification", method };
  }
  if (!hasId) {
    return { kind: "invalid", id: null };
  }
  return { kind: "request", id, method, params: recordOf(params) ?? {} };
}

export function writeMcpMessage(message: unknown): string {
  return JSON.stringify(message);
}

export function argumentRecord(value: unknown): Record<string, unknown> | undefined {
  return value === undefined ? {} : recordOf(value);
}
