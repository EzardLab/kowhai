import type { ReviewOutcome } from "./review";

export type SummaryReport =
  | { readonly ok: true; readonly paperId: string; readonly dropped: number }
  | { readonly ok: false; readonly paperId: string; readonly reason: string; readonly message: string };

export interface WaitingSummary {
  readonly id: string;
  readonly paperId: string;
  readonly title: string;
  readonly text: string;
}

export interface SummaryConfirm {
  readonly summaryId: string;
  readonly text?: string;
}

export interface SummaryReject {
  readonly summaryId: string;
  readonly reason: string;
}

export interface SummariesBridge {
  readonly write: (paperId: string) => Promise<SummaryReport>;
  readonly cancel: () => Promise<boolean>;
  readonly running: () => Promise<string | null>;
  readonly waiting: () => Promise<readonly WaitingSummary[]>;
  readonly confirm: (summaryId: string, text?: string) => Promise<ReviewOutcome>;
  readonly reject: (summaryId: string, reason: string) => Promise<ReviewOutcome>;
}

export const summaryChannels = {
  write: "summaries:write",
  cancel: "summaries:cancel",
  running: "summaries:running",
  waiting: "summaries:waiting",
  confirm: "summaries:confirm",
  reject: "summaries:reject",
} as const;

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function filledAt(value: object, key: string): string | undefined {
  const field = stringAt(value, key);
  return field === "" ? undefined : field;
}

export function isSummaryReport(value: unknown): value is SummaryReport {
  if (!isRecord(value) || filledAt(value, "paperId") === undefined) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === false) {
    return stringAt(value, "reason") !== undefined && stringAt(value, "message") !== undefined;
  }
  const dropped: unknown = Reflect.get(value, "dropped");
  return ok === true && typeof dropped === "number" && Number.isInteger(dropped) && dropped >= 0;
}

export function isWaitingSummaries(value: unknown): value is readonly WaitingSummary[] {
  return Array.isArray(value) && value.every((each: unknown) => isRecord(each) && ["id", "paperId", "title", "text"].every((key) => stringAt(each, key) !== undefined));
}

export function parseSummaryConfirm(value: unknown): SummaryConfirm | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const summaryId = filledAt(value, "summaryId");
  const text: unknown = Reflect.get(value, "text");
  if (summaryId === undefined || (text !== undefined && typeof text !== "string")) {
    return undefined;
  }
  return text === undefined ? { summaryId } : { summaryId, text };
}

export function parseSummaryReject(value: unknown): SummaryReject | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const summaryId = filledAt(value, "summaryId");
  const reason = stringAt(value, "reason");
  return summaryId === undefined || reason === undefined ? undefined : { summaryId, reason };
}
