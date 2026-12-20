import { finishJob, getComparison, listComparisonCells, proposeComparisonCells, startJob, type Comparison, type ComparisonCell, type ComparisonQuestion, type Job, type JobEnd, type Library, type ProposedCell } from "@kowhai/core";
import { toProposedClaim } from "./claims-job";
import { answerQuestions, supportedAnswers, type AnswerQuestionsError, type AnswerQuestionsOptions, type AnswerQuestionsResult, type CheckedAnswer } from "./compare";
import { isSupported } from "./summary";

export interface CompareJobInput extends AnswerQuestionsOptions {
  readonly comparisonId: string;
  readonly tableName: string;
  readonly paperId: string;
  readonly requestedBy: string;
  readonly answer?: (options: AnswerQuestionsOptions) => Promise<AnswerQuestionsResult>;
  readonly onJobStarted?: (jobId: string) => void;
}

export type CompareJobError = AnswerQuestionsError | { readonly kind: "no-support" } | { readonly kind: "library"; readonly code: string; readonly message: string };

export type CompareJobResult =
  | { readonly ok: true; readonly job: Job; readonly cells: readonly ComparisonCell<"pending">[]; readonly dropped: number; readonly answeredMeanwhile: number }
  | { readonly ok: false; readonly job: Job | undefined; readonly error: CompareJobError };

export function compareJobLine(kept: number, dropped: number, answeredMeanwhile = 0): string {
  const line = `${String(kept)} ${kept === 1 ? "answer" : "answers"}, ${String(dropped)} left out: its quote is not in the paper`;
  return answeredMeanwhile === 0 ? line : `${line}, ${String(answeredMeanwhile)} not stored: the cell was filled or its question removed meanwhile`;
}

export function emptyQuestions(library: Library, comparison: Comparison, paperId: string): readonly ComparisonQuestion[] {
  if (!comparison.paperIds.includes(paperId)) {
    return [];
  }
  const cells = listComparisonCells(library, { comparisonId: comparison.id, paperId });
  const answered = new Set(cells.filter((cell) => cell.state !== "rejected").map((cell) => cell.questionId));
  return comparison.questions.filter((question) => !answered.has(question.id));
}

function stillEmpty(library: Library, comparisonId: string, paperId: string): ReadonlySet<string> {
  const comparison = getComparison(library, comparisonId);
  return new Set(comparison === undefined ? [] : emptyQuestions(library, comparison, paperId).map((question) => question.id));
}

export function toProposedCell(answer: CheckedAnswer, paperId: string, pages: readonly string[]): ProposedCell {
  const { text, page, quote, quoteCheck } = toProposedClaim(answer, pages);
  return { paperId, questionId: answer.questionId, text, page, quote, ...(quoteCheck === undefined ? {} : { quoteCheck }) };
}

function libraryError(error: { readonly error: string; readonly message: string }): CompareJobError {
  return { kind: "library", code: error.error, message: error.message };
}

function endFor(error: AnswerQuestionsError): JobEnd {
  if (error.kind === "cancelled") {
    return { outcome: "cancelled" };
  }
  const message = "message" in error ? `${error.kind}: ${error.message}` : error.kind;
  return { outcome: "failed", summary: message.slice(0, 500), ...("sessionId" in error ? { sessionId: error.sessionId } : {}) };
}

export async function runCompareJob(library: Library, input: CompareJobInput): Promise<CompareJobResult> {
  const { comparisonId, tableName, paperId, requestedBy, answer = answerQuestions, onEvent, onJobStarted, ...options } = input;
  const started = startJob(library, requestedBy, { kind: "compare", paperIds: [paperId], topic: tableName });
  if (!started.ok) {
    return { ok: false, job: undefined, error: libraryError(started) };
  }
  const jobId = started.value.id;
  onJobStarted?.(jobId);
  let model: string | undefined;
  const result = await answer({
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
  const kept = supportedAnswers(result.answers);
  const dropped = result.answers.filter((each) => !isSupported(each.check)).length;
  if (kept.length === 0 && dropped > 0) {
    return { ok: false, job: finish({ outcome: "failed", summary: "no-support", sessionId }), error: { kind: "no-support" } };
  }
  const empty = stillEmpty(library, comparisonId, paperId);
  const fresh = kept.filter((each) => empty.has(each.questionId));
  const answeredMeanwhile = kept.length - fresh.length;
  const proposed = fresh.length === 0 ? { ok: true as const, value: [] } : proposeComparisonCells(library, { jobId, comparisonId, cells: fresh.map((each) => toProposedCell(each, paperId, options.pages)) });
  if (!proposed.ok) {
    return { ok: false, job: finish({ outcome: "failed", summary: proposed.message.slice(0, 500), sessionId }), error: libraryError(proposed) };
  }
  const ended = finishJob(library, jobId, { outcome: "succeeded", sessionId, summary: compareJobLine(fresh.length, dropped, answeredMeanwhile), ...modelField });
  if (!ended.ok) {
    return { ok: false, job: started.value, error: libraryError(ended) };
  }
  return { ok: true, job: ended.value, cells: proposed.value, dropped, answeredMeanwhile };
}
