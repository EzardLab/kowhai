export type AgentName = "claude" | "codex";

export const agentNames: readonly AgentName[] = ["claude", "codex"];

export interface TerminalSize {
  readonly cols: number;
  readonly rows: number;
}

export interface OpenTerminalRequest extends TerminalSize {
  readonly id: string;
  readonly agent: AgentName;
}

export type OpenTerminalResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

export type TerminalEvent =
  | { readonly kind: "data"; readonly id: string; readonly data: string }
  | { readonly kind: "exit"; readonly id: string; readonly exitCode: number };

export interface AgentTerminalBridge {
  readonly open: (request: OpenTerminalRequest) => Promise<OpenTerminalResult>;
  readonly write: (id: string, data: string) => void;
  readonly resize: (id: string, size: TerminalSize) => void;
  readonly close: (id: string) => void;
  readonly onEvent: (listener: (event: TerminalEvent) => void) => () => void;
}

export const agentTerminalChannels = {
  open: "agent-terminal:open",
  write: "agent-terminal:write",
  resize: "agent-terminal:resize",
  close: "agent-terminal:close",
  event: "agent-terminal:event",
} as const;

const idPattern = /^[0-9a-f-]{36}$/;
const maxSide = 1_000;

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

function isSide(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= maxSide;
}

export function parseTerminalId(value: unknown): string | undefined {
  return typeof value === "string" && idPattern.test(value) ? value : undefined;
}

export function parseTerminalSize(value: unknown): TerminalSize | undefined {
  const cols = field(value, "cols");
  const rows = field(value, "rows");
  return isSide(cols) && isSide(rows) ? { cols, rows } : undefined;
}

export function parseOpenTerminal(value: unknown): OpenTerminalRequest | undefined {
  const id = parseTerminalId(field(value, "id"));
  const agent = agentNames.find((name) => name === field(value, "agent"));
  const size = parseTerminalSize(value);
  return id === undefined || agent === undefined || size === undefined ? undefined : { id, agent, ...size };
}

export function isOpenTerminalResult(value: unknown): value is OpenTerminalResult {
  const ok = field(value, "ok");
  return ok === true || (ok === false && typeof field(value, "message") === "string");
}

export function isTerminalEvent(value: unknown): value is TerminalEvent {
  if (parseTerminalId(field(value, "id")) === undefined) {
    return false;
  }
  const kind = field(value, "kind");
  return (kind === "data" && typeof field(value, "data") === "string") || (kind === "exit" && typeof field(value, "exitCode") === "number");
}
