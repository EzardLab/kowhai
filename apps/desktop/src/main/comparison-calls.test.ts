import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, getComparison, listComparisonCells, proposeComparisonCells, startJob, type ComparisonCell } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import type { ComparisonExportOutcome, ComparisonOutcome } from "../shared/comparisons";
import { changeComparison, comparisonTable, exportComparison, listComparisonSummaries } from "./comparison-calls";
import { LibraryHost } from "./library-host";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-comparisons-")), mode: "off", store: undefined });
}

function paper(library: LibraryHost, title: string): string {
  const added = addPaper(library.library, library.owner().id, { csl: { type: "article-journal", title } });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return added.value.id;
}

function made(outcome: ComparisonOutcome): string {
  if (!outcome.ok) {
    throw new Error(outcome.message);
  }
  return outcome.id;
}

function propose(library: LibraryHost, comparisonId: string, cells: readonly { paperId: string; questionId: string; text: string; page: number; exact: string }[]): ComparisonCell<"pending">[] {
  const job = startJob(library.library, library.owner().id, { kind: "extract-claims", paperIds: cells.map((cell) => cell.paperId) });
  if (!job.ok) {
    throw new Error(job.message);
  }
  const proposed = proposeComparisonCells(library.library, {
    jobId: job.value.id,
    comparisonId,
    cells: cells.map((cell) => ({ paperId: cell.paperId, questionId: cell.questionId, text: cell.text, page: cell.page, quote: { exact: cell.exact, prefix: "", suffix: "" } })),
  });
  if (!proposed.ok) {
    throw new Error(proposed.message);
  }
  return proposed.value;
}

describe("changeComparison", () => {
  it("creates a table, renames it, adds papers and questions and lists it", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const b = paper(library, "Reduced-order models");
    const id = made(changeComparison(library, { kind: "create", name: " 熱流模型 ", paperIds: [a] }));
    expect(changeComparison(library, { kind: "rename", id, name: "熱流比較" })).toEqual({ ok: true, id });
    made(changeComparison(library, { kind: "add-papers", id, paperIds: [b] }));
    made(changeComparison(library, { kind: "add-question", id, text: "用什麼方法？" }));
    made(changeComparison(library, { kind: "add-question", id, text: "資料集？" }));
    const table = comparisonTable(library.library, id);
    expect(table?.name).toBe("熱流比較");
    expect(table?.rows).toEqual([
      { paperId: a, title: "Thermal striping", hasPdf: false },
      { paperId: b, title: "Reduced-order models", hasPdf: false },
    ]);
    expect(table?.columns.map((column) => column.text)).toEqual(["用什麼方法？", "資料集？"]);
    expect(listComparisonSummaries(library.library)).toEqual([{ id, name: "熱流比較", papers: 2, questions: 2, waiting: 0 }]);
    await library.close();
  });

  it("rewrites a question as a new column and drops the old column's answers", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const id = made(changeComparison(library, { kind: "create", name: "表", paperIds: [a] }));
    const first = made(changeComparison(library, { kind: "add-question", id, text: "方法" }));
    propose(library, id, [{ paperId: a, questionId: first, text: "LES", page: 2, exact: "we use LES" }]);
    const second = made(changeComparison(library, { kind: "replace-question", id, questionId: first, text: "用什麼方法？" }));
    expect(second).not.toBe(first);
    expect(getComparison(library.library, id)?.questions.map((question) => question.text)).toEqual(["用什麼方法？"]);
    expect(listComparisonCells(library.library, { comparisonId: id })).toEqual([]);
    await library.close();
  });

  it("keeps the old question when the new text is refused", async () => {
    const library = await host();
    const id = made(changeComparison(library, { kind: "create", name: "表" }));
    const first = made(changeComparison(library, { kind: "add-question", id, text: "方法" }));
    expect(changeComparison(library, { kind: "replace-question", id, questionId: first, text: "  " })).toEqual({ ok: false, message: "問題要有 1 到 500 個字" });
    expect(getComparison(library.library, id)?.questions.map((question) => question.id)).toEqual([first]);
    await library.close();
  });

  it("confirms, edits and rejects pending cells and shows the newest confirmed answer", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const id = made(changeComparison(library, { kind: "create", name: "表", paperIds: [a] }));
    const q = made(changeComparison(library, { kind: "add-question", id, text: "方法" }));
    const [first, second, third] = propose(library, id, [
      { paperId: a, questionId: q, text: "LES", page: 2, exact: "we use LES" },
      { paperId: a, questionId: q, text: "RANS", page: 4, exact: "RANS closes it" },
      { paperId: a, questionId: q, text: "DNS", page: 5, exact: "DNS checks it" },
    ]);
    const shown = comparisonTable(library.library, id)?.pending.map((cell) => [cell.text, cell.page, cell.quote, cell.quoteCheck]);
    expect(shown?.toSorted((x, y) => Number(x[1]) - Number(y[1]))).toEqual([
      ["LES", 3, "we use LES", "unchecked"],
      ["RANS", 5, "RANS closes it", "unchecked"],
      ["DNS", 6, "DNS checks it", "unchecked"],
    ]);
    expect(listComparisonSummaries(library.library)[0]?.waiting).toBe(3);
    made(changeComparison(library, { kind: "reject", cellId: first?.id ?? "", reason: "答錯了" }));
    made(changeComparison(library, { kind: "confirm", cellId: second?.id ?? "", text: "RANS k-ε" }));
    const table = comparisonTable(library.library, id);
    expect(table?.pending.map((cell) => cell.id)).toEqual([third?.id]);
    expect(table?.answers).toEqual([expect.objectContaining({ text: "RANS k-ε", originalText: "RANS", state: "verified", page: 5 })]);
    expect(changeComparison(library, { kind: "confirm", cellId: first?.id ?? "" })).toEqual({ ok: false, message: "這一格已經處理過，或已不存在。" });
    expect(changeComparison(library, { kind: "reject", cellId: third?.id ?? "", reason: "" })).toEqual({ ok: false, message: "退回要寫原因" });
    await library.close();
  });

  it("takes papers out and removes a table", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const b = paper(library, "Reduced-order models");
    const id = made(changeComparison(library, { kind: "create", name: "表", paperIds: [a, b] }));
    made(changeComparison(library, { kind: "remove-papers", id, paperIds: [a] }));
    expect(comparisonTable(library.library, id)?.rows.map((row) => row.paperId)).toEqual([b]);
    made(changeComparison(library, { kind: "remove", id }));
    expect(comparisonTable(library.library, id)).toBeNull();
    expect(changeComparison(library, { kind: "rename", id, name: "x" })).toEqual({ ok: false, message: "找不到這個比較表，可能已經在另一台電腦刪掉了" });
    await library.close();
  });
});

describe("exportComparison", () => {
  it("writes the table as CSV to the chosen file and reports where", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const id = made(changeComparison(library, { kind: "create", name: "熱流/模型", paperIds: [a] }));
    made(changeComparison(library, { kind: "add-question", id, text: "方法" }));
    const written: { path: string; text: string }[] = [];
    const asked: string[] = [];
    const outcome: ComparisonExportOutcome = await exportComparison(library, { id, format: "csv" }, {
      chooseFile: (name) => {
        asked.push(name);
        return Promise.resolve(`/out/${name}`);
      },
      writeText: (path, text) => {
        written.push({ path, text });
        return Promise.resolve();
      },
    });
    expect(asked).toEqual(["熱流-模型.csv"]);
    expect(outcome).toEqual({ kind: "saved", path: "/out/熱流-模型.csv" });
    expect(written[0]?.text).toBe("\uFEFF論文,方法\r\nThermal striping,\r\n");
    await library.close();
  });

  it("writes nothing when the person cancels, and says when the table is gone", async () => {
    const library = await host();
    const id = made(changeComparison(library, { kind: "create", name: "表" }));
    const deps = {
      chooseFile: () => Promise.resolve(undefined),
      writeText: () => Promise.reject(new Error("should not write")),
    };
    expect(await exportComparison(library, { id, format: "markdown" }, deps)).toEqual({ kind: "cancelled" });
    expect(await exportComparison(library, { id: "missing", format: "markdown" }, deps)).toEqual({ kind: "failed", message: "找不到這個比較表" });
    await library.close();
  });
});
