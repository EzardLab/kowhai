import { describe, expect, it } from "vitest";
import type { ComparisonTable } from "../shared/comparisons";
import { comparisonCsv, comparisonFileName, comparisonMarkdown } from "./comparison-export";

const table: ComparisonTable = {
  id: "t1",
  name: "熱流模型",
  rows: [
    { paperId: "p1", title: "Thermal striping, revisited", hasPdf: true },
    { paperId: "p2", title: "A | B models", hasPdf: false },
  ],
  columns: [
    { id: "q1", text: "用什麼方法？" },
    { id: "q2", text: "資料集" },
  ],
  answers: [
    { id: "c1", paperId: "p1", questionId: "q1", text: 'LES with "wall" model\nand RANS', page: 3, quote: "we use LES", quoteCheck: "matched", state: "verified" },
    { id: "c2", paperId: "p2", questionId: "q2", text: "=SUM(A1)", page: 1, quote: "data", quoteCheck: "matched", state: "verified" },
  ],
  pending: [{ id: "c3", paperId: "p2", questionId: "q1", text: "還沒確認", page: 2, quote: "x", quoteCheck: "matched", state: "pending" }],
};

describe("comparisonCsv", () => {
  it("writes one line per paper with only confirmed answers and their page, quoted where needed", () => {
    expect(comparisonCsv(table)).toBe(
      [
        "\uFEFF論文,用什麼方法？,資料集",
        '"Thermal striping, revisited","LES with ""wall"" model\nand RANS（第 3 頁）",',
        "A | B models,,'=SUM(A1)（第 1 頁）",
        "",
      ].join("\r\n"),
    );
  });
});

describe("comparisonMarkdown", () => {
  it("writes a Markdown table with pipes and line breaks escaped", () => {
    expect(comparisonMarkdown(table)).toBe(
      [
        "# 熱流模型",
        "",
        "| 論文 | 用什麼方法？ | 資料集 |",
        "| --- | --- | --- |",
        '| Thermal striping, revisited | LES with "wall" model<br>and RANS（第 3 頁） |  |',
        "| A \\| B models |  | =SUM(A1)（第 1 頁） |",
        "",
      ].join("\n"),
    );
  });
});

describe("comparisonFileName", () => {
  it("keeps the name safe for every system", () => {
    expect(comparisonFileName("熱流/模型: v2?", "csv")).toBe("熱流-模型- v2-.csv");
    expect(comparisonFileName("   ", "markdown")).toBe("比較表.md");
    expect(comparisonFileName("x".repeat(300), "csv")).toBe(`${"x".repeat(100)}.csv`);
  });
});
