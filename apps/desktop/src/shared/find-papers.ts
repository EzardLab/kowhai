export type FoundOutcome = "proposed" | "in-library" | "already-pending" | "duplicate" | "not-resolved";

export interface FoundRow {
  readonly title: string;
  readonly doi?: string;
  readonly arxivId?: string;
  readonly outcome: FoundOutcome;
  readonly message?: string;
}

export type FindPapersReport =
  | { readonly ok: true; readonly summary: string; readonly found: readonly FoundRow[] }
  | { readonly ok: false; readonly reason: string; readonly message: string };

export type CandidateState = "pending" | "verified" | "rejected";

export interface PaperCandidateView {
  readonly id: string;
  readonly title: string;
  readonly authors: string;
  readonly year?: string;
  readonly venue?: string;
  readonly doi?: string;
  readonly arxivId?: string;
  readonly reason: string;
  readonly state: CandidateState;
  readonly rejectReason?: string;
  readonly source?: string;
  readonly inLibrary?: boolean;
}

export type CandidateOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface FindPapersBridge {
  readonly start: (topic: string) => Promise<FindPapersReport>;
  readonly cancel: () => Promise<boolean>;
  readonly running: () => Promise<boolean>;
  readonly candidates: () => Promise<readonly PaperCandidateView[]>;
  readonly confirm: (candidateId: string) => Promise<CandidateOutcome>;
  readonly reject: (candidateId: string, reason: string) => Promise<CandidateOutcome>;
  readonly related: (paperId: string) => Promise<FindPapersReport>;
}

export const findPapersChannels = {
  start: "find-papers:start",
  cancel: "find-papers:cancel",
  running: "find-papers:running",
  candidates: "find-papers:candidates",
  confirm: "find-papers:confirm",
  reject: "find-papers:reject",
} as const;

export const maxTopicLength = 500;

export interface CandidateRejectInput {
  readonly candidateId: string;
  readonly reason: string;
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function optionalString(value: object, key: string): boolean {
  const field: unknown = Reflect.get(value, key);
  return field === undefined || typeof field === "string";
}

export function parseTopic(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const topic = value.replace(/\s+/gu, " ").trim();
  return topic === "" || topic.length > maxTopicLength ? undefined : topic;
}

export function parseCandidateId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function parseCandidateReject(value: unknown): CandidateRejectInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const candidateId = stringAt(value, "candidateId");
  const reason = stringAt(value, "reason");
  return candidateId === undefined || candidateId === "" || reason === undefined ? undefined : { candidateId, reason };
}

const outcomes: readonly unknown[] = ["proposed", "in-library", "already-pending", "duplicate", "not-resolved"];
const states: readonly unknown[] = ["pending", "verified", "rejected"];

function isFoundRow(value: unknown): value is FoundRow {
  return (
    isRecord(value) &&
    stringAt(value, "title") !== undefined &&
    outcomes.includes(Reflect.get(value, "outcome")) &&
    ["doi", "arxivId", "message"].every((key) => optionalString(value, key))
  );
}

export function isFindPapersReport(value: unknown): value is FindPapersReport {
  if (!isRecord(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === false) {
    return stringAt(value, "reason") !== undefined && stringAt(value, "message") !== undefined;
  }
  const found: unknown = Reflect.get(value, "found");
  return ok === true && stringAt(value, "summary") !== undefined && Array.isArray(found) && found.every(isFoundRow);
}

function isCandidate(value: unknown): value is PaperCandidateView {
  return (
    isRecord(value) &&
    ["id", "title", "authors", "reason"].every((key) => stringAt(value, key) !== undefined) &&
    states.includes(Reflect.get(value, "state")) &&
    ["year", "venue", "doi", "arxivId", "rejectReason", "source"].every((key) => optionalString(value, key)) &&
    ["undefined", "boolean"].includes(typeof Reflect.get(value, "inLibrary"))
  );
}

export function isCandidateList(value: unknown): value is readonly PaperCandidateView[] {
  return Array.isArray(value) && value.every(isCandidate);
}

export function isCandidateOutcome(value: unknown): value is CandidateOutcome {
  if (!isRecord(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true || (ok === false && stringAt(value, "message") !== undefined);
}
