import { finishJob, proposeSummary, startJob, type Job, type JobEnd, type Library, type PaperSummary } from "@kowhai/core";
import { isSupported, summaryText, writeSummary, type WriteSummaryError, type WriteSummaryOptions, type WriteSummaryResult } from "./summary";

export interface SummaryJobInput extends WriteSummaryOptions {
  readonly paperId: string;
  readonly requestedBy: string;
  readonly write?: (options: WriteSummaryOptions) => Promise<WriteSummaryResult>;
  readonly onJobStarted?: (jobId: string) => void;
}

export type SummaryJobError = WriteSummaryError | { readonly kind: "no-support" } | { readonly kind: "library"; readonly code: string; readonly message: string };

export type SummaryJobResult =
  | { readonly ok: true; readonly job: Job; readonly summary: PaperSummary<"pending">; readonly dropped: number }
  | { readonly ok: false; readonly job: Job | undefined; readonly error: SummaryJobError };

export function summaryJobLine(kept: number, dropped: number): string {
  return `${String(kept)} ${kept === 1 ? "sentence" : "sentences"}, ${String(dropped)} left out: its quote is not in the paper`;
}

function libraryError(error: { readonly error: string; readonly message: string }): SummaryJobError {
  return { kind: "library", code: error.error, message: error.message };
}

function endFor(error: WriteSummaryError): JobEnd {
  if (error.kind === "cancelled") {
    return { outcome: "cancelled" };
  }
  const message = "message" in error ? `${error.kind}: ${error.message}` : error.kind;
  return { outcome: "failed", summary: message.slice(0, 500), ...("sessionId" in error ? { sessionId: error.sessionId } : {}) };
}

export async function runSummaryJob(library: Library, input: SummaryJobInput): Promise<SummaryJobResult> {
  const { paperId, requestedBy, write = writeSummary, onEvent, onJobStarted, ...options } = input;
  const started = startJob(library, requestedBy, { kind: "summarize", paperIds: [paperId] });
  if (!started.ok) {
    return { ok: false, job: undefined, error: libraryError(started) };
  }
  const jobId = started.value.id;
  onJobStarted?.(jobId);
  let model: string | undefined;
  const result = await write({
    ...options,
    onEvent: (event) => {
      if (event.kind === "init") {
        model = event.model;
      }
      onEvent?.(event);
    },
  });
  const modelField = model === undefined ? {} : { model };
  const finish = (end: JobEnd): Job => {
    const ended = finishJob(library, jobId, { ...end, ...modelField });
    return ended.ok ? ended.value : started.value;
  };
  if (!result.ok) {
    return { ok: false, job: finish(endFor(result.error)), error: result.error };
  }
  const sessionId = result.run.sessionId;
  const kept = result.sentences.filter((sentence) => isSupported(sentence.check));
  const dropped = result.sentences.length - kept.length;
  if (kept.length === 0) {
    return { ok: false, job: finish({ outcome: "failed", summary: "no-support", sessionId }), error: { kind: "no-support" } };
  }
  const proposed = proposeSummary(library, { jobId, paperId, text: summaryText(kept) });
  if (!proposed.ok) {
    return { ok: false, job: finish({ outcome: "failed", summary: proposed.message.slice(0, 500), sessionId }), error: libraryError(proposed) };
  }
  const ended = finishJob(library, jobId, { outcome: "succeeded", sessionId, summary: summaryJobLine(kept.length, dropped), ...modelField });
  if (!ended.ok) {
    return { ok: false, job: started.value, error: libraryError(ended) };
  }
  return { ok: true, job: ended.value, summary: proposed.value, dropped };
}
