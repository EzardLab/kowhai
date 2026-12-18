export interface JsonRpcReply {
  readonly id: number | string | null;
  readonly result?: unknown;
  readonly error?: { readonly code: number; readonly message: string };
}

export function readJsonRpcReply(line: string): JsonRpcReply {
  const value: unknown = JSON.parse(line);
  if (typeof value !== "object" || value === null || Array.isArray(value) || Reflect.get(value, "jsonrpc") !== "2.0") {
    throw new Error(`Not a JSON-RPC reply: ${line}`);
  }
  return value as JsonRpcReply;
}

export function readJsonText(text: string): unknown {
  return JSON.parse(text);
}
