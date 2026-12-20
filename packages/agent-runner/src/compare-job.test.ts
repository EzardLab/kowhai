import { addMember, addPaper, comparisonAnswer, createComparison, finishJob, isPendingComparisonCell, listComparisonCells, listJobs, openLibrary, proposeComparisonCells, removeComparison, removeComparisonQuestion, startJob, verifyComparisonCell, type Comparison, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { AnswerQuestionsResult } from "./compare";
import { compareJobLine, runCompareJob } from "./compare-job";
import { checkQuote } from "./quote-check";

function setup(): { library: Library; member: Member; paperId: string; table: Comparison } {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(++id)}`,
  });
  const member = addMember(library, { name: "Ezard", color: "#F2B705" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  const paper = addPaper(library, member.value.id, { csl: { type: "article-journal", title: "Deck twin" } });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  const table = createComparison(library, member.value.id, { name: "Gas twins", paperIds: [paper.value.id], questions: ["Which solver?", "How many sensors?", "Which wind speeds?"] });
  if (!table.ok) {
    throw new Error(table.message);
  }
  return { library, member: member.value, paperId: paper.value.id, table: table.value };
}

const pages = ["The flow is solved with OpenFOAM simpleFoam on a fine mesh.", "Twenty-four point sensors were placed on the deck."];
const run = { ok: true as const, text: "", structured: undefined, sessionId: "session-1", numTurns: 2, durationMs: 10, costUsd: 0, claudePath: "claude" };

function answered(answers: readonly { questionId: string; text: string; page: number; quote: string }[]): () => Promise<AnswerQuestionsResult> {
  return () => Promise.resolve({ ok: true, run, answers: answers.map((answer) => ({ ...answer, check: checkQuote(answer.quote, answer.page, pages) })) });
}

function questionIds(table: Comparison): [string, string, string] {
  const [first, second, third] = table.questions.map((question) => question.id);
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error("three questions expected");
  }
  return [first, second, third];
}

describe("runCompareJob", () => {
  it("stores only the answers whose quotes were found, as pending cells, and finishes the job", async () => {
    const { library, member, paperId, table } = setup();
    const [solver, sensors, wind] = questionIds(table);
    const answer = answered([
      { questionId: solver, text: "simpleFoam", page: 1, quote: "solved with OpenFOAM simpleFoam" },
      { questionId: sensors, text: "24 sensors", page: 1, quote: "Twenty-four point sensors were placed" },
      { questionId: wind, text: "2 to 12 m/s", page: 2, quote: "Wind speeds of 2, 6 and 12 m/s were tested." },
    ]);
    const started: string[] = [];
    const result = await runCompareJob(library, {
      comparisonId: table.id,
      tableName: table.name,
      paperId,
      requestedBy: member.id,
      title: "Deck twin",
      pages,
      questions: table.questions,
      timeoutMs: 1,
      answer,
      onJobStarted: (jobId) => {
        started.push(jobId);
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.dropped).toBe(1);
    expect(result.cells.map((cell) => [cell.questionId, cell.state, cell.page, cell.quoteCheck])).toEqual([
      [solver, "pending", 0, "matched"],
      [sensors, "pending", 1, "other-page"],
    ]);
    expect(result.cells[1]?.quote.exact).toBe("Twenty-four point sensors were placed");
    expect(result.job).toMatchObject({ kind: "compare", topic: "Gas twins", paperIds: [paperId], outcome: "succeeded", sessionId: "session-1", summary: "2 answers, 1 left out: its quote is not in the paper" });
    expect(started).toEqual([result.job.id]);
    expect(listComparisonCells(library, { comparisonId: table.id, questionId: wind })).toEqual([]);
    expect(comparisonAnswer(library, table.id, paperId, solver)).toBeUndefined();
    const [first] = listComparisonCells(library, { comparisonId: table.id, questionId: solver });
    if (first === undefined || !isPendingComparisonCell(first)) {
      throw new Error("a pending cell expected");
    }
    expect(verifyComparisonCell(library, first, member)).toMatchObject({ ok: true, value: { state: "verified" } });
    expect(comparisonAnswer(library, table.id, paperId, solver)).toMatchObject({ text: "simpleFoam" });
  });

  it("succeeds with no cells when the paper answers none of the questions", async () => {
    const { library, member, paperId, table } = setup();
    const result = await runCompareJob(library, { comparisonId: table.id, tableName: table.name, paperId, requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1, answer: answered([]) });
    expect(result).toMatchObject({ ok: true, cells: [], dropped: 0, job: { outcome: "succeeded", summary: "0 answers, 0 left out: its quote is not in the paper" } });
  });

  it("fails and stores nothing when no answer has a quote from the paper", async () => {
    const { library, member, paperId, table } = setup();
    const [solver] = questionIds(table);
    const answer = answered([{ questionId: solver, text: "Made up", page: 1, quote: "Words this paper never had." }]);
    const result = await runCompareJob(library, { comparisonId: table.id, tableName: table.name, paperId, requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1, answer });
    expect(result).toMatchObject({ ok: false, error: { kind: "no-support" }, job: { outcome: "failed", summary: "no-support" } });
    expect(listComparisonCells(library)).toEqual([]);
  });

  it("finishes the job as failed or cancelled when the run does not succeed", async () => {
    const { library, member, paperId, table } = setup();
    const base = { comparisonId: table.id, tableName: table.name, paperId, requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1 };
    const failing = (): Promise<AnswerQuestionsResult> => Promise.resolve({ ok: false, error: { kind: "claude-error", message: "Not logged in", sessionId: "s", exitCode: 1 } });
    expect(await runCompareJob(library, { ...base, answer: failing })).toMatchObject({ ok: false, job: { outcome: "failed", summary: "claude-error: Not logged in", sessionId: "s" } });
    const cancelled = (): Promise<AnswerQuestionsResult> => Promise.resolve({ ok: false, error: { kind: "cancelled" } });
    expect(await runCompareJob(library, { ...base, answer: cancelled })).toMatchObject({ ok: false, job: { outcome: "cancelled" } });
    expect(listComparisonCells(library)).toEqual([]);
  });

  it("starts no job for an unknown paper", async () => {
    const { library, member, table } = setup();
    const answer = (): Promise<AnswerQuestionsResult> => Promise.reject(new Error("must not run"));
    const result = await runCompareJob(library, { comparisonId: table.id, tableName: table.name, paperId: "nope", requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1, answer });
    expect(result).toMatchObject({ ok: false, job: undefined, error: { kind: "library", code: "paper-not-found" } });
    expect(listJobs(library)).toEqual([]);
  });
});

describe("runCompareJob when the table changes during the run", () => {
  it("stores no answer for a question that was deleted, or for a cell someone filled meanwhile, and keeps the paper's other answers", async () => {
    const { library, member, paperId, table } = setup();
    const [solver, sensors, wind] = questionIds(table);
    const answers = [
      { questionId: solver, text: "simpleFoam", page: 1, quote: "solved with OpenFOAM simpleFoam" },
      { questionId: sensors, text: "24 sensors", page: 2, quote: "Twenty-four point sensors were placed" },
      { questionId: wind, text: "fine mesh", page: 1, quote: "OpenFOAM simpleFoam on a fine mesh" },
    ];
    const answer = async (): Promise<AnswerQuestionsResult> => {
      const removed = removeComparisonQuestion(library, table.id, solver);
      expect(removed.ok).toBe(true);
      const other = startJob(library, member.id, { kind: "compare", paperIds: [paperId] });
      if (!other.ok) {
        throw new Error(other.message);
      }
      const filled = proposeComparisonCells(library, { jobId: other.value.id, comparisonId: table.id, cells: [{ paperId, questionId: sensors, text: "From another device", page: 1, quote: { exact: "Twenty-four", prefix: "", suffix: "" } }] });
      expect(filled.ok).toBe(true);
      finishJob(library, other.value.id, { outcome: "succeeded" });
      return answered(answers)();
    };
    const result = await runCompareJob(library, { comparisonId: table.id, tableName: table.name, paperId, requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1, answer });
    expect(result).toMatchObject({ ok: true, dropped: 0, answeredMeanwhile: 2 });
    if (!result.ok) {
      return;
    }
    expect(result.cells.map((cell) => cell.questionId)).toEqual([wind]);
    expect(listComparisonCells(library, { comparisonId: table.id, questionId: sensors }).map((cell) => cell.text)).toEqual(["From another device"]);
    expect(result.job.summary).toBe("1 answer, 0 left out: its quote is not in the paper, 2 not stored: the cell was filled or its question removed meanwhile");
  });

  it("stores nothing and still ends the job when the table was deleted during the run", async () => {
    const { library, member, paperId, table } = setup();
    const [solver] = questionIds(table);
    const answer = async (): Promise<AnswerQuestionsResult> => {
      removeComparison(library, table.id);
      return answered([{ questionId: solver, text: "simpleFoam", page: 1, quote: "solved with OpenFOAM simpleFoam" }])();
    };
    const result = await runCompareJob(library, { comparisonId: table.id, tableName: table.name, paperId, requestedBy: member.id, title: "t", pages, questions: table.questions, timeoutMs: 1, answer });
    expect(result).toMatchObject({ ok: true, cells: [], answeredMeanwhile: 1, job: { outcome: "succeeded" } });
    expect(listComparisonCells(library)).toEqual([]);
  });
});

describe("compareJobLine", () => {
  it("says how many answers were kept and left out", () => {
    expect(compareJobLine(1, 0)).toBe("1 answer, 0 left out: its quote is not in the paper");
    expect(compareJobLine(3, 2)).toBe("3 answers, 2 left out: its quote is not in the paper");
    expect(compareJobLine(1, 0, 1)).toBe("1 answer, 0 left out: its quote is not in the paper, 1 not stored: the cell was filled or its question removed meanwhile");
  });
});
