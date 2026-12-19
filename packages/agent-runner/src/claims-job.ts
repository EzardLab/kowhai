import { finishJob, proposeClaims, startJob, type Claim, type Job, type JobEnd, type Library, type ProposedClaim, type TextQuote } from "@kowhai/core";
import { extractClaims, type CheckedClaim, type ExtractClaimsError, type ExtractClaimsOptions, type ExtractClaimsResult } from "./claims";
import type { QuoteCheck } from "./quote-check";

export const quoteContextLength = 32;

export interface ClaimsJobInput extends Omit<ExtractClaimsOptions, "title" | "pages"> {
  readonly paperId: string;
  readonly requestedBy: string;
  readonly title: string;
  readonly pages: readonly string[];
  readonly extract?: (options: ExtractClaimsOptions) => Promise<ExtractClaimsResult>;
  readonly onJobStarted?: (jobId: string) => void;
}

export interface ProposedWithCheck {
  readonly claim: Claim<"pending">;
  readonly check: QuoteCheck;
}

export type ClaimsJobError = ExtractClaimsError | { readonly kind: "library"; readonly code: string; readonly message: string };

export type ClaimsJobResult =
  | { readonly ok: true; readonly job: Job; readonly claims: readonly ProposedWithCheck[] }
  | { readonly ok: false; readonly job: Job | undefined; readonly error: ClaimsJobError };

export function toProposedClaim(claim: CheckedClaim, pages: readonly string[]): ProposedClaim {
  const check = claim.check;
  if (check.kind === "matched" || check.kind === "other-page") {
    const text = pages[check.page - 1] ?? "";
    const quote: TextQuote = {
      exact: text.slice(check.start, check.end),
      prefix: text.slice(Math.max(0, check.start - quoteContextLength), check.start),
      suffix: text.slice(check.end, check.end + quoteContextLength),
    };
    return { text: claim.text, page: check.page - 1, quote, quoteCheck: check.kind };
  }
  return { text: claim.text, page: Math.max(0, claim.page - 1), quote: { exact: claim.quote, prefix: "", suffix: "" }, quoteCheck: check.kind };
}

export function jobSummary(claims: readonly CheckedClaim[]): string {
  const flagged = claims.filter((claim) => claim.check.kind !== "matched").length;
  return `${claims.length} claims, ${flagged} quotes not matched on their page`;
}

function libraryError(error: { readonly error: string; readonly message: string }): ClaimsJobError {
  return { kind: "library", code: error.error, message: error.message };
}

function endFor(error: ExtractClaimsError): JobEnd {
  if (error.kind === "cancelled") {
    return { outcome: "cancelled" };
  }
  const message = "message" in error ? `${error.kind}: ${error.message}` : error.kind;
  return { outcome: "failed", summary: message.slice(0, 500), ...("sessionId" in error ? { sessionId: error.sessionId } : {}) };
}

export async function runClaimsJob(library: Library, input: ClaimsJobInput): Promise<ClaimsJobResult> {
  const { paperId, requestedBy, extract = extractClaims, onEvent, onJobStarted, ...options } = input;
  const started = startJob(library, requestedBy, { kind: "extract-claims", paperIds: [paperId] });
  if (!started.ok) {
    return { ok: false, job: undefined, error: libraryError(started) };
  }
  const jobId = started.value.id;
  onJobStarted?.(jobId);
  let model: string | undefined;
  const result = await extract({
    ...options,
    onEvent: (event) => {
      if (event.kind === "init") {
        model = event.model;
      }
      onEvent?.(event);
    },
  });
  const modelField = model === undefined ? {} : { model };
  if (!result.ok) {
    const ended = finishJob(library, jobId, { ...endFor(result.error), ...modelField });
    return { ok: false, job: ended.ok ? ended.value : started.value, error: result.error };
  }
  const proposed = proposeClaims(library, { jobId, paperId, claims: result.claims.map((claim) => toProposedClaim(claim, options.pages)) });
  if (!proposed.ok) {
    const ended = finishJob(library, jobId, { outcome: "failed", summary: proposed.message.slice(0, 500), sessionId: result.run.sessionId, ...modelField });
    return { ok: false, job: ended.ok ? ended.value : started.value, error: libraryError(proposed) };
  }
  const ended = finishJob(library, jobId, { outcome: "succeeded", sessionId: result.run.sessionId, summary: jobSummary(result.claims), ...modelField });
  if (!ended.ok) {
    return { ok: false, job: started.value, error: libraryError(ended) };
  }
  return {
    ok: true,
    job: ended.value,
    claims: proposed.value.map((claim, index) => ({ claim, check: result.claims[index]?.check ?? { kind: "not-found", claimedPage: claim.page + 1 } })),
  };
}
