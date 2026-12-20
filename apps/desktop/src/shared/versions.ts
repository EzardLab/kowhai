export type VersionReason = "manual" | "auto" | "before-restore";

export interface VersionCounts {
  readonly members: number;
  readonly papers: number;
  readonly annotations: number;
  readonly verifiedClaims: number;
  readonly notes: number;
}

export interface VersionSummary {
  readonly id: string;
  readonly createdAt: string;
  readonly reason: VersionReason;
  readonly label?: string;
  readonly counts: VersionCounts;
}

export type RestoreOutcome =
  | { readonly ok: true; readonly restored: string; readonly backup: string; readonly added: number; readonly removed: number; readonly changed: number }
  | { readonly ok: false; readonly message: string };

export type ExportOutcome =
  | { readonly ok: true; readonly folder: string; readonly files: number; readonly papers: number; readonly committed: boolean }
  | { readonly ok: false; readonly cancelled: boolean; readonly message: string };

export interface VersionsBridge {
  readonly list: () => Promise<readonly VersionSummary[]>;
  readonly save: (label: string) => Promise<VersionSummary>;
  readonly restore: (id: string) => Promise<RestoreOutcome>;
  readonly exportFolder: () => Promise<ExportOutcome>;
  readonly onChanged: (listener: () => void) => () => void;
}

export const versionChannels = {
  list: "versions:list",
  save: "versions:save",
  restore: "versions:restore",
  exportFolder: "versions:export-folder",
  changed: "versions:changed",
} as const;

const reasons: readonly unknown[] = ["manual", "auto", "before-restore"];
const countKeys = ["members", "papers", "annotations", "verifiedClaims", "notes"] as const;

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function hasStrings(value: object, keys: readonly string[]): boolean {
  return keys.every((key) => typeof Reflect.get(value, key) === "string");
}

export function isVersionSummary(value: unknown): value is VersionSummary {
  if (!isObject(value) || !hasStrings(value, ["id", "createdAt"]) || !reasons.includes(Reflect.get(value, "reason"))) {
    return false;
  }
  const label: unknown = Reflect.get(value, "label");
  const counts: unknown = Reflect.get(value, "counts");
  return (label === undefined || typeof label === "string") && isObject(counts) && countKeys.every((key) => isCount(Reflect.get(counts, key)));
}

export function isVersionList(value: unknown): value is readonly VersionSummary[] {
  return Array.isArray(value) && value.every(isVersionSummary);
}

export function isRestoreOutcome(value: unknown): value is RestoreOutcome {
  if (!isObject(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === false) {
    return hasStrings(value, ["message"]);
  }
  return ok === true && hasStrings(value, ["restored", "backup"]) && ["added", "removed", "changed"].every((key) => isCount(Reflect.get(value, key)));
}

export function isExportOutcome(value: unknown): value is ExportOutcome {
  if (!isObject(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === false) {
    return hasStrings(value, ["message"]) && typeof Reflect.get(value, "cancelled") === "boolean";
  }
  return (
    ok === true &&
    hasStrings(value, ["folder"]) &&
    isCount(Reflect.get(value, "files")) &&
    isCount(Reflect.get(value, "papers")) &&
    typeof Reflect.get(value, "committed") === "boolean"
  );
}
