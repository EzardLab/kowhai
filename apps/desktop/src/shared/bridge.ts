export type AgentSelfTestResult =
  | { readonly ok: true; readonly reply: string; readonly claudePath: string }
  | { readonly ok: false; readonly reason: string; readonly message: string };

export interface AgentBridge {
  readonly selfTest: () => Promise<AgentSelfTestResult>;
}

export interface KowhaiBridge {
  readonly platform: string;
  readonly version: string;
  readonly agent: AgentBridge;
}

export const ipcChannels = {
  agentSelfTest: "agent:self-test",
} as const;

function hasString(value: object, key: string): boolean {
  return typeof Reflect.get(value, key) === "string";
}

export function isAgentSelfTestResult(value: unknown): value is AgentSelfTestResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === true) {
    return hasString(value, "reply") && hasString(value, "claudePath");
  }
  return ok === false && hasString(value, "reason") && hasString(value, "message");
}
