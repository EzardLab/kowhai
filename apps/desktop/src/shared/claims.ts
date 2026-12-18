export type ExtractClaimsReport =
  | { readonly ok: true; readonly paperId: string; readonly proposed: number; readonly flagged: number }
  | { readonly ok: false; readonly paperId: string; readonly reason: string; readonly message: string };

export interface ClaimsBridge {
  readonly extract: (paperId: string) => Promise<ExtractClaimsReport>;
  readonly cancel: () => Promise<boolean>;
  readonly running: () => Promise<string | null>;
}

export const claimsChannels = {
  extract: "claims:extract",
  cancel: "claims:cancel",
  running: "claims:running",
} as const;

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function countAt(value: object, key: string): boolean {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "number" && Number.isInteger(field) && field >= 0;
}

export function parsePaperId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function isExtractClaimsReport(value: unknown): value is ExtractClaimsReport {
  if (!isRecord(value) || stringAt(value, "paperId") === undefined) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === false) {
    return stringAt(value, "reason") !== undefined && stringAt(value, "message") !== undefined;
  }
  return ok === true && countAt(value, "proposed") && countAt(value, "flagged");
}

export function isRunningPaper(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value !== "");
}
