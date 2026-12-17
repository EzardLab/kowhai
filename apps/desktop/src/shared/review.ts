export type ClaimReviewState = "pending" | "verified" | "rejected";

export type ClaimQuoteCheck = "matched" | "other-page" | "not-found" | "too-short" | "unchecked";

export interface ReviewQuote {
  readonly exact: string;
  readonly prefix: string;
  readonly suffix: string;
}

export interface ReviewClaim {
  readonly id: string;
  readonly text: string;
  readonly page: number;
  readonly quote: ReviewQuote;
  readonly quoteCheck: ClaimQuoteCheck;
  readonly state: ClaimReviewState;
  readonly reason?: string;
  readonly originalText?: string;
}

export interface ReviewPaper {
  readonly id: string;
  readonly title: string;
  readonly claims: readonly ReviewClaim[];
}

export type ReviewOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface ReviewBridge {
  readonly list: () => Promise<readonly ReviewPaper[]>;
  readonly confirm: (claimId: string, text?: string) => Promise<ReviewOutcome>;
  readonly reject: (claimId: string, reason: string) => Promise<ReviewOutcome>;
}

export const reviewChannels = {
  list: "review:list",
  confirm: "review:confirm",
  reject: "review:reject",
} as const;

export interface ConfirmInput {
  readonly claimId: string;
  readonly text?: string;
}

export interface RejectInput {
  readonly claimId: string;
  readonly reason: string;
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

export function parseConfirmInput(value: unknown): ConfirmInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const claimId = stringAt(value, "claimId");
  const text: unknown = Reflect.get(value, "text");
  if (claimId === undefined || (text !== undefined && typeof text !== "string")) {
    return undefined;
  }
  return text === undefined ? { claimId } : { claimId, text };
}

export function parseRejectInput(value: unknown): RejectInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const claimId = stringAt(value, "claimId");
  const reason = stringAt(value, "reason");
  return claimId === undefined || reason === undefined ? undefined : { claimId, reason };
}

const states: readonly unknown[] = ["pending", "verified", "rejected"];
const checks: readonly unknown[] = ["matched", "other-page", "not-found", "too-short", "unchecked"];

function isQuote(value: unknown): value is ReviewQuote {
  return isRecord(value) && ["exact", "prefix", "suffix"].every((key) => stringAt(value, key) !== undefined);
}

function isClaim(value: unknown): value is ReviewClaim {
  if (!isRecord(value)) {
    return false;
  }
  const page: unknown = Reflect.get(value, "page");
  const reason: unknown = Reflect.get(value, "reason");
  const originalText: unknown = Reflect.get(value, "originalText");
  return (
    stringAt(value, "id") !== undefined &&
    stringAt(value, "text") !== undefined &&
    typeof page === "number" &&
    Number.isInteger(page) &&
    page >= 1 &&
    isQuote(Reflect.get(value, "quote")) &&
    checks.includes(Reflect.get(value, "quoteCheck")) &&
    states.includes(Reflect.get(value, "state")) &&
    (reason === undefined || typeof reason === "string") &&
    (originalText === undefined || typeof originalText === "string")
  );
}

export function isReviewPapers(value: unknown): value is readonly ReviewPaper[] {
  return (
    Array.isArray(value) &&
    value.every((paper: unknown) => {
      if (!isRecord(paper)) {
        return false;
      }
      const claims: unknown = Reflect.get(paper, "claims");
      return stringAt(paper, "id") !== undefined && stringAt(paper, "title") !== undefined && Array.isArray(claims) && claims.every(isClaim);
    })
  );
}

export function isReviewOutcome(value: unknown): value is ReviewOutcome {
  if (!isRecord(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true || (ok === false && stringAt(value, "message") !== undefined);
}
