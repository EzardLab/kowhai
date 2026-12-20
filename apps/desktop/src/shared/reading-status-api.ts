export type ReadingStatus = "unread" | "reading" | "read";

export type ReadingStatusAction =
  | { readonly kind: "set"; readonly paperId: string; readonly status: ReadingStatus }
  | { readonly kind: "start"; readonly paperId: string };

export type ReadingStatusOutcome = { readonly ok: true; readonly status: ReadingStatus } | { readonly ok: false; readonly message: string };

export const readingStatusChannel = "library:reading-status";

const statuses: readonly unknown[] = ["unread", "reading", "read"];

const longestId = 200;
const longestMessage = 1000;

export function isReadingStatus(value: unknown): value is ReadingStatus {
  return statuses.includes(value);
}

const text = (value: unknown, longest: number): value is string => typeof value === "string" && value.length <= longest;

export function parseReadingStatusAction(value: unknown): ReadingStatusAction | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  const paperId: unknown = Reflect.get(value, "paperId");
  const status: unknown = Reflect.get(value, "status");
  if (!text(paperId, longestId)) {
    return undefined;
  }
  switch (kind) {
    case "set":
      return isReadingStatus(status) ? { kind, paperId, status } : undefined;
    case "start":
      return { kind, paperId };
    default:
      return undefined;
  }
}

export function isReadingStatusOutcome(value: unknown): value is ReadingStatusOutcome {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true ? isReadingStatus(Reflect.get(value, "status")) : ok === false && text(Reflect.get(value, "message"), longestMessage);
}
