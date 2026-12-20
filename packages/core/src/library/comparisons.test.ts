import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addComparisonPapers,
  addComparisonQuestion,
  addMember,
  addPaper,
  comparisonAnswer,
  createComparison,
  finishJob,
  getComparison,
  getComparisonCell,
  isPendingComparisonCell,
  listComparisonCells,
  listComparisons,
  proposeComparisonCells,
  rejectComparisonCell,
  removeComparison,
  removeComparisonPapers,
  removeComparisonQuestion,
  removePaper,
  renameComparison,
  restoreLibrary,
  startJob,
  verifyComparisonCell,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Member, Result } from "./types";

function testLibrary(prefix = "a"): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function copyTo(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc));
}

const quote = { exact: "a k-epsilon model", prefix: "we use ", suffix: " for" };

interface Seeded {
  readonly library: Library;
  readonly member: Member;
  readonly first: string;
  readonly second: string;
  readonly table: string;
  readonly method: string;
  readonly dataset: string;
  readonly job: string;
}

function seeded(): Seeded {
  const library = testLibrary();
  const member = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const first = value(addPaper(library, member.id, { csl: { type: "article", title: "First" } })).id;
  const second = value(addPaper(library, member.id, { csl: { type: "article", title: "Second" } })).id;
  const table = value(createComparison(library, member.id, { name: "Gas dispersion", paperIds: [first, second], questions: ["Method", "Dataset"] }));
  const [method, dataset] = table.questions;
  if (method === undefined || dataset === undefined) {
    throw new Error("The table should have two questions");
  }
  const job = value(startJob(library, member.id, { kind: "extract-claims", paperIds: [first, second] })).id;
  return { library, member, first, second, table: table.id, method: method.id, dataset: dataset.id, job };
}

describe("a comparison table", () => {
  it("has papers as rows and a person's questions as columns, in the order they were added", () => {
    const { library, member, first, second, table, method, dataset } = seeded();
    const read = getComparison(library, table);
    expect(read).toMatchObject({ name: "Gas dispersion", createdBy: member.id, paperIds: [first, second] });
    expect(read?.questions.map((question) => question.text)).toEqual(["Method", "Dataset"]);
    expect(read?.questions.map((question) => question.id)).toEqual([method, dataset]);
    const result = value(addComparisonQuestion(library, member.id, table, "  Result "));
    expect(result).toMatchObject({ text: "Result", addedBy: member.id });
    expect(getComparison(library, table)?.questions.map((question) => question.text)).toEqual(["Method", "Dataset", "Result"]);
    expect(listComparisons(library).map((found) => found.id)).toEqual([table]);
  });

  it("renames, changes its papers and questions, and is removed with its cells", () => {
    const { library, member, first, second, table, method, job } = seeded();
    const third = value(addPaper(library, member.id, { csl: { type: "article", title: "Third" } })).id;
    expect(value(renameComparison(library, table, "Dispersion")).name).toBe("Dispersion");
    expect(value(addComparisonPapers(library, table, [third, first])).paperIds).toEqual([first, second, third]);
    expect(value(removeComparisonPapers(library, table, [second])).paperIds).toEqual([first, third]);
    value(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "k-epsilon", page: 3, quote }] }));
    expect(value(removeComparisonQuestion(library, table, method)).questions.map((question) => question.text)).toEqual(["Dataset"]);
    expect(listComparisonCells(library, { comparisonId: table })).toEqual([]);
    value(removeComparison(library, table));
    expect(getComparison(library, table)).toBeUndefined();
    expect(listComparisons(library)).toEqual([]);
  });

  it("refuses an empty name or question, an unknown member, paper, table or question, writing nothing", () => {
    const { library, member, table } = seeded();
    const before = Y.encodeStateVector(library.doc);
    expect(createComparison(library, member.id, { name: "  " })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(createComparison(library, "nobody", { name: "T" })).toMatchObject({ ok: false, error: "member-not-found" });
    expect(createComparison(library, member.id, { name: "T", paperIds: ["missing"] })).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(createComparison(library, member.id, { name: "T", questions: [" "] })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(renameComparison(library, "missing", "T")).toMatchObject({ ok: false, error: "comparison-not-found" });
    expect(renameComparison(library, table, "")).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addComparisonPapers(library, table, ["missing"])).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(addComparisonQuestion(library, member.id, table, "")).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addComparisonQuestion(library, member.id, "missing", "Q")).toMatchObject({ ok: false, error: "comparison-not-found" });
    expect(removeComparisonQuestion(library, table, "missing")).toMatchObject({ ok: false, error: "question-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("loses a removed paper's row and cells", () => {
    const { library, first, second, table, method, job } = seeded();
    value(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "k-epsilon", page: 3, quote }] }));
    value(removePaper(library, first));
    expect(getComparison(library, table)?.paperIds).toEqual([second]);
    expect(listComparisonCells(library)).toEqual([]);
  });

  it("keeps both devices' questions and papers when they change the table at once", () => {
    const { library, member, table } = seeded();
    const device = testLibrary("b");
    copyTo(library, device);
    value(addComparisonQuestion(library, member.id, table, "Result"));
    value(addComparisonQuestion(device, member.id, table, "Wind speed"));
    const added = value(addPaper(device, member.id, { csl: { type: "article", title: "Third" } })).id;
    value(addComparisonPapers(device, table, [added]));
    copyTo(library, device);
    copyTo(device, library);
    for (const each of [library, device]) {
      const read = getComparison(each, table);
      expect(read?.questions.map((question) => question.text).sort()).toEqual(["Dataset", "Method", "Result", "Wind speed"]);
      expect(read?.paperIds).toContain(added);
      expect(read).toEqual(getComparison(library, table));
    }
  });
});

describe("a comparison cell", () => {
  it("comes from an agent as pending with a quote and page, and is not the answer yet", () => {
    const { library, first, table, method, job } = seeded();
    const [cell] = value(
      proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: " k-epsilon RANS ", page: 3, quote, quoteCheck: "matched" }] }),
    );
    expect(cell).toMatchObject({ comparisonId: table, paperId: first, questionId: method, jobId: job, text: "k-epsilon RANS", page: 3, quote, quoteCheck: "matched", state: "pending" });
    expect(getComparisonCell(library, cell?.id ?? "")).toEqual(cell);
    expect(comparisonAnswer(library, table, first, method)).toBeUndefined();
  });

  it("becomes the answer when a member confirms it, keeping the agent's text when edited", () => {
    const { library, member, first, table, method, job } = seeded();
    value(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "k-epsilon", page: 3, quote }] }));
    const [cell] = listComparisonCells(library, { comparisonId: table, paperId: first, questionId: method, state: "pending" });
    if (cell === undefined || !isPendingComparisonCell(cell)) {
      throw new Error("The cell should be pending");
    }
    const confirmed = value(verifyComparisonCell(library, cell, member, { text: "RANS with k-epsilon" }));
    expect(confirmed).toMatchObject({ state: "verified", verifiedBy: member.id, text: "RANS with k-epsilon", originalText: "k-epsilon" });
    expect(comparisonAnswer(library, table, first, method)).toEqual(confirmed);
    expect(verifyComparisonCell(library, cell, member)).toMatchObject({ ok: false, error: "already-reviewed" });
  });

  it("can be rejected with a reason", () => {
    const { library, member, first, table, method, job } = seeded();
    const [cell] = value(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "LES", page: 2, quote }] }));
    if (cell === undefined) {
      throw new Error("No cell");
    }
    const rejected = value(rejectComparisonCell(library, cell, member, "They used RANS"));
    expect(rejected).toMatchObject({ state: "rejected", rejectionReason: "They used RANS" });
    expect(comparisonAnswer(library, table, first, method)).toBeUndefined();
    expect(rejectComparisonCell(library, cell, member, "again")).toMatchObject({ ok: false, error: "already-reviewed" });
  });

  it("refuses a whole batch when one cell is for a paper or question outside the table, or the job is finished, writing nothing", () => {
    const { library, member, first, second, table, method, job } = seeded();
    const outside = value(addPaper(library, member.id, { csl: { type: "article", title: "Outside" } })).id;
    const good = { paperId: first, questionId: method, text: "k-epsilon", page: 3, quote };
    const before = Y.encodeStateVector(library.doc);
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [good, { ...good, paperId: outside }] })).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [good, { ...good, paperId: second, questionId: "missing" }] })).toMatchObject({ ok: false, error: "question-not-found" });
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [good, { ...good, text: " " }] })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [{ ...good, quote: { exact: "", prefix: "", suffix: "" } }] })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: "missing", cells: [good] })).toMatchObject({ ok: false, error: "comparison-not-found" });
    expect(proposeComparisonCells(library, { jobId: "missing", comparisonId: table, cells: [good] })).toMatchObject({ ok: false, error: "job-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
    value(finishJob(library, job, { outcome: "succeeded" }));
    expect(proposeComparisonCells(library, { jobId: job, comparisonId: table, cells: [good] })).toMatchObject({ ok: false, error: "job-finished" });
  });

  it("the newest confirmed cell is the answer", () => {
    const { library, member, first, table, method, job } = seeded();
    const cells = value(
      proposeComparisonCells(library, {
        jobId: job,
        comparisonId: table,
        cells: [
          { paperId: first, questionId: method, text: "One", page: 1, quote },
          { paperId: first, questionId: method, text: "Two", page: 2, quote },
        ],
      }),
    );
    const [one, two] = cells;
    if (one === undefined || two === undefined) {
      throw new Error("Two cells expected");
    }
    value(verifyComparisonCell(library, two, member));
    const later = value(verifyComparisonCell(library, one, member));
    expect(comparisonAnswer(library, table, first, method)).toEqual(later);
  });

  it("hides cells whose row or question went away on another device, and shows them again with a restored version", () => {
    const { library, first, table, method, job } = seeded();
    const version = testLibrary("v");
    const device = testLibrary("b");
    copyTo(library, device);
    const [cell] = value(proposeComparisonCells(device, { jobId: job, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "k-epsilon", page: 3, quote }] }));
    value(removeComparisonQuestion(library, table, method));
    copyTo(device, library);
    expect(listComparisonCells(library)).toEqual([]);
    expect(getComparisonCell(library, cell?.id ?? "")).toBeUndefined();
    copyTo(device, version);
    value(restoreLibrary(library, version));
    expect(listComparisonCells(library).map((each) => each.id)).toEqual([cell?.id]);
  });
});

describe("a compare job", () => {
  it("is its own job kind, names the table in its topic and holds the cells it proposes", () => {
    const { library, member, first, table, method } = seeded();
    const job = value(startJob(library, member.id, { kind: "compare", paperIds: [first], topic: "Gas dispersion" }));
    expect(job).toMatchObject({ kind: "compare", topic: "Gas dispersion", paperIds: [first] });
    const [cell] = value(proposeComparisonCells(library, { jobId: job.id, comparisonId: table, cells: [{ paperId: first, questionId: method, text: "k-epsilon", page: 3, quote }] }));
    expect(cell).toMatchObject({ jobId: job.id, state: "pending" });
  });
});
