import { describe, expect, it } from "vitest";
import {
  isCompareFillStart,
  isComparisonExportOutcome,
  isComparisonFills,
  isComparisonOutcome,
  isComparisonSummaries,
  isComparisonTable,
  parseCompareFillRequest,
  parseComparisonAction,
  parseComparisonExport,
  parseComparisonId,
  type ComparisonTable,
} from "./comparisons";

const table: ComparisonTable = {
  id: "t1",
  name: "熱流模型",
  rows: [{ paperId: "p1", title: "Thermal striping", hasPdf: true }],
  columns: [{ id: "q1", text: "用什麼方法？" }],
  answers: [
    { id: "c1", paperId: "p1", questionId: "q1", text: "LES", page: 3, quote: "we use LES", quoteCheck: "matched", state: "verified", originalText: "大渦模擬" },
  ],
  pending: [{ id: "c2", paperId: "p1", questionId: "q1", text: "RANS", page: 4, quote: "RANS is used", quoteCheck: "unchecked", state: "pending" }],
};

describe("parseComparisonAction", () => {
  it("accepts every action the screen sends", () => {
    expect(parseComparisonAction({ kind: "create", name: "表" })).toEqual({ kind: "create", name: "表" });
    expect(parseComparisonAction({ kind: "create", name: "表", paperIds: ["p1"] })).toEqual({ kind: "create", name: "表", paperIds: ["p1"] });
    expect(parseComparisonAction({ kind: "rename", id: "t1", name: "新名" })).toEqual({ kind: "rename", id: "t1", name: "新名" });
    expect(parseComparisonAction({ kind: "remove", id: "t1" })).toEqual({ kind: "remove", id: "t1" });
    expect(parseComparisonAction({ kind: "add-papers", id: "t1", paperIds: ["p1", "p2"] })).toEqual({ kind: "add-papers", id: "t1", paperIds: ["p1", "p2"] });
    expect(parseComparisonAction({ kind: "remove-papers", id: "t1", paperIds: ["p1"] })).toEqual({ kind: "remove-papers", id: "t1", paperIds: ["p1"] });
    expect(parseComparisonAction({ kind: "add-question", id: "t1", text: "資料集？" })).toEqual({ kind: "add-question", id: "t1", text: "資料集？" });
    expect(parseComparisonAction({ kind: "replace-question", id: "t1", questionId: "q1", text: "方法？" })).toEqual({
      kind: "replace-question",
      id: "t1",
      questionId: "q1",
      text: "方法？",
    });
    expect(parseComparisonAction({ kind: "remove-question", id: "t1", questionId: "q1" })).toEqual({ kind: "remove-question", id: "t1", questionId: "q1" });
    expect(parseComparisonAction({ kind: "confirm", cellId: "c1" })).toEqual({ kind: "confirm", cellId: "c1" });
    expect(parseComparisonAction({ kind: "confirm", cellId: "c1", text: "改過" })).toEqual({ kind: "confirm", cellId: "c1", text: "改過" });
    expect(parseComparisonAction({ kind: "reject", cellId: "c1", reason: "答錯了" })).toEqual({ kind: "reject", cellId: "c1", reason: "答錯了" });
  });

  it("refuses anything else", () => {
    expect(parseComparisonAction(null)).toBeUndefined();
    expect(parseComparisonAction({ kind: "drop-database" })).toBeUndefined();
    expect(parseComparisonAction({ kind: "create" })).toBeUndefined();
    expect(parseComparisonAction({ kind: "add-papers", id: "t1", paperIds: [] })).toBeUndefined();
    expect(parseComparisonAction({ kind: "add-papers", id: "t1", paperIds: [1] })).toBeUndefined();
    expect(parseComparisonAction({ kind: "add-question", id: "t1", text: "x".repeat(5001) })).toBeUndefined();
    expect(parseComparisonAction({ kind: "confirm", cellId: "c1", text: 3 })).toBeUndefined();
    expect(parseComparisonAction({ kind: "reject", cellId: "c1" })).toBeUndefined();
    expect(parseComparisonAction({ kind: "verify", cellId: "c1" })).toBeUndefined();
  });
});

describe("parseComparisonExport and parseComparisonId", () => {
  it("takes a table id and csv or markdown", () => {
    expect(parseComparisonExport({ id: "t1", format: "csv" })).toEqual({ id: "t1", format: "csv" });
    expect(parseComparisonExport({ id: "t1", format: "markdown" })).toEqual({ id: "t1", format: "markdown" });
    expect(parseComparisonExport({ id: "t1", format: "xlsx" })).toBeUndefined();
    expect(parseComparisonExport({ format: "csv" })).toBeUndefined();
    expect(parseComparisonId("t1")).toBe("t1");
    expect(parseComparisonId(3)).toBeUndefined();
  });
});

describe("checks on what main returns", () => {
  it("knows a table, a list, an outcome and an export outcome", () => {
    expect(isComparisonTable(table)).toBe(true);
    expect(isComparisonTable({ ...table, rows: [{ paperId: 1 }] })).toBe(false);
    expect(isComparisonTable({ ...table, rows: [{ paperId: "p1", title: "A" }] })).toBe(false);
    expect(isComparisonTable({ ...table, pending: [{ ...table.pending[0], state: "maybe" }] })).toBe(false);
    expect(isComparisonSummaries([{ id: "t1", name: "表", papers: 2, questions: 3, waiting: 1 }])).toBe(true);
    expect(isComparisonSummaries([{ id: "t1", name: "表", papers: -1, questions: 3, waiting: 1 }])).toBe(false);
    expect(isComparisonOutcome({ ok: true, id: "t1" })).toBe(true);
    expect(isComparisonOutcome({ ok: false, message: "不行" })).toBe(true);
    expect(isComparisonOutcome({ ok: true })).toBe(false);
    expect(isComparisonExportOutcome({ kind: "saved", path: "/tmp/a.csv" })).toBe(true);
    expect(isComparisonExportOutcome({ kind: "cancelled" })).toBe(true);
    expect(isComparisonExportOutcome({ kind: "failed", message: "磁碟滿了" })).toBe(true);
    expect(isComparisonExportOutcome({ kind: "saved" })).toBe(false);
  });

  it("takes a table whatever the length of its quotes, titles and answers, since core sets no limit", () => {
    const long = "x".repeat(20_000);
    const answer = { ...table.answers[0], quote: long, text: long, originalText: long };
    const pending = { ...table.pending[0], quote: long };
    expect(isComparisonTable({ ...table, name: long, rows: [{ paperId: "p1", title: long, hasPdf: false }], columns: [{ id: "q1", text: long }], answers: [answer], pending: [pending] })).toBe(true);
    expect(isComparisonSummaries([{ id: "t1", name: long, papers: 1, questions: 1, waiting: 0 }])).toBe(true);
    expect(isComparisonOutcome({ ok: false, message: long })).toBe(true);
    expect(isComparisonExportOutcome({ kind: "saved", path: long })).toBe(true);
  });
});

describe("filling a table with AI", () => {
  it("reads a request for the whole table or one row", () => {
    expect(parseCompareFillRequest({ comparisonId: "t1" })).toEqual({ comparisonId: "t1" });
    expect(parseCompareFillRequest({ comparisonId: "t1", paperId: "p1" })).toEqual({ comparisonId: "t1", paperId: "p1" });
    for (const bad of [null, "t1", {}, { comparisonId: "" }, { comparisonId: "t1", paperId: 3 }, { comparisonId: "t1", paperId: "" }]) {
      expect(parseCompareFillRequest(bad)).toBeUndefined();
    }
  });

  it("checks what main says about a start and the fills in progress", () => {
    expect(isCompareFillStart({ ok: true, taskId: "queued-2", place: 1 })).toBe(true);
    expect(isCompareFillStart({ ok: true, taskId: "job-1" })).toBe(true);
    expect(isCompareFillStart({ ok: false, message: "佇列已滿" })).toBe(true);
    expect(isCompareFillStart({ ok: true, taskId: "q", place: 0 })).toBe(false);
    expect(isCompareFillStart({ ok: false })).toBe(false);
    expect(isComparisonFills([{ taskId: "queued-1", comparisonId: "t1", state: "running" }, { taskId: "queued-2", comparisonId: "t1", paperId: "p1", state: "queued", place: 2 }])).toBe(true);
    expect(isComparisonFills([{ taskId: "queued-1", comparisonId: "t1", state: "done" }])).toBe(false);
    expect(isComparisonFills({})).toBe(false);
  });
});
