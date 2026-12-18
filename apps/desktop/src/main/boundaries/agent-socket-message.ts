export interface AgentRequest {
  readonly id: string;
  readonly token: string;
  readonly call: string;
  readonly input: unknown;
}

export type AgentRequestRead = { readonly ok: true; readonly request: AgentRequest } | { readonly ok: false; readonly id: string | undefined };

const maxIdLength = 100;
const maxNameLength = 200;

function shortString(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

export function readAgentRequest(line: string): AgentRequestRead {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return { ok: false, id: undefined };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, id: undefined };
  }
  const record = value as Record<string, unknown>;
  const id = shortString(record["id"], maxIdLength) ? record["id"] : undefined;
  if (id === undefined || !shortString(record["token"], maxNameLength) || !shortString(record["call"], maxNameLength)) {
    return { ok: false, id };
  }
  return { ok: true, request: { id, token: record["token"], call: record["call"], input: record["input"] } };
}

export interface AgentReply {
  readonly id: string | null;
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: { readonly code: string; readonly message: string };
}

export interface AgentSocketInfo {
  readonly path: string;
  readonly token: string;
  readonly pid: number;
}

function parsedObject(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  return value as Record<string, unknown>;
}

export function readAgentReply(line: string): AgentReply {
  const record = parsedObject(line);
  const id = record["id"];
  const ok = record["ok"];
  if ((typeof id !== "string" && id !== null) || typeof ok !== "boolean") {
    throw new Error("A reply needs id and ok");
  }
  const error = record["error"];
  if (error === undefined) {
    return { id, ok, ...("value" in record ? { value: record["value"] } : {}) };
  }
  const details = typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {};
  const code = details["code"];
  const message = details["message"];
  if (typeof code !== "string" || typeof message !== "string") {
    throw new Error("A reply's error needs code and message");
  }
  return { id, ok, error: { code, message } };
}

export function readAgentSocketInfo(text: string): AgentSocketInfo {
  const record = parsedObject(text);
  const path = record["path"];
  const token = record["token"];
  const pid = record["pid"];
  if (typeof path !== "string" || typeof token !== "string" || typeof pid !== "number" || !Number.isInteger(pid)) {
    throw new Error("The agent socket file needs path, token and pid");
  }
  return { path, token, pid };
}
