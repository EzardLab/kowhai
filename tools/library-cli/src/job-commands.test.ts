import { describe, expect, it } from "vitest";
import type { AppCall } from "./app-client.ts";
import { findComparison, isJobCommand, parseJobArgs, runJobCommand } from "./job-commands.ts";

const tables = [
  { id: "tbl-1234", name: "Gas twins", papers: 3, questions: 2, waiting: 0 },
  { id: "tbl-5678", name: "Heat models", papers: 1, questions: 1, waiting: 4 },
];
const snapshot = { papers: [{ id: "aaaa-1111", csl: { title: "Molten salt" }, doi: "10.5555/Salt" }], collections: [] };

async function run(args: readonly string[], reply: unknown) {
  const parsed = parseJobArgs(args);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  const sent: unknown[] = [];
  const call = (name: string, input?: unknown): Promise<AppCall> => {
    if (name === "library:list-papers") {
      return Promise.resolve({ ok: true, value: snapshot });
    }
    if (name === "comparisons:list") {
      return Promise.resolve({ ok: true, value: tables });
    }
    sent.push([name, input]);
    return Promise.resolve({ ok: true, value: reply });
  };
  return { result: await runJobCommand(parsed.command, call), sent };
}

describe("parseJobArgs", () => {
  it("knows its own commands and says what is wrong", () => {
    expect(["find-papers", "extract-claims", "summarize", "tasks"].every(isJobCommand)).toBe(true);
    expect(["papers", "accept", undefined].some(isJobCommand)).toBe(false);
    for (const args of [["find-papers"], ["find-papers", "x".repeat(501)], ["find-papers", "--fast"], ["extract-claims"], ["extract-claims", "a", "b"], ["summarize"], ["summarize", "a", "b"], ["tasks", "now"]]) {
      expect(parseJobArgs(args), args.join(" ")).toMatchObject({ ok: false });
    }
    expect(parseJobArgs(["find-papers", "loop", " twins"])).toEqual({ ok: true, command: { kind: "find-papers", topic: "loop twins" } });
  });
});

describe("runJobCommand", () => {
  it("starts a search and says it is not finished", async () => {
    const { result, sent } = await run(["find-papers", "loop twins"], { ok: true, taskId: "t1" });
    expect(sent).toEqual([["jobs:find-papers", "loop twins"]]);
    expect(result.ok).toBe(true);
    expect(result.text).toContain("not finished");
  });

  it("says a job waits in line instead of refusing it when Kowhai runs as many as it may", async () => {
    const { result } = await run(["find-papers", "loop twins"], { ok: true, taskId: "queued-4", place: 2 });
    expect(result.ok).toBe(true);
    expect(result.text).toContain("Queued, number 2 in line");
    expect(result.text).toContain("under 任務");
  });

  it("finds the paper by DOI and passes on why a job did not start", async () => {
    const { result, sent } = await run(["extract-claims", "10.5555/salt"], { ok: false, message: "這篇論文沒有 PDF，AI 沒有內容可讀。" });
    expect(sent).toEqual([["jobs:extract-claims", "aaaa-1111"]]);
    expect(result).toEqual({ ok: false, text: "Not started. 這篇論文沒有 PDF，AI 沒有內容可讀。" });
    const summary = await run(["summarize", "aaaa"], { ok: true, taskId: "t2" });
    expect(summary.sent).toEqual([["jobs:summarize", "aaaa-1111"]]);
    expect(summary.result.ok).toBe(true);
    const unknown = await run(["extract-claims", "nope"], undefined);
    expect(unknown.sent).toEqual([]);
    expect(unknown.result.text).toContain("No paper nope");
  });

  it("lists jobs with how they ended, without control characters", async () => {
    const shared = { kind: "find-papers", startedAt: "2026-12-19T09:00:00.000Z", proposed: 0, waiting: 0 };
    const { result } = await run(
      ["tasks"],
      [
        { ...shared, state: "running", subject: "loop\u001b twins" },
        { ...shared, state: "succeeded", subject: "salts", proposed: 3, waiting: 2 },
        { ...shared, state: "failed", subject: "old", problem: "找不到 Claude Code。" },
        { ...shared, state: "queued", subject: "next", place: 1 },
      ],
    );
    expect(result.text.split("\n")).toEqual([
      "running · find-papers · loop twins · 2026-12-19T09:00:00.000Z",
      "finished · find-papers · salts · 2026-12-19T09:00:00.000Z · 3 proposed, 2 waiting for the person",
      "failed · find-papers · old · 2026-12-19T09:00:00.000Z · 找不到 Claude Code。",
      "waiting for a free slot · find-papers · next · 2026-12-19T09:00:00.000Z",
    ]);
  });
});

describe("compare-fill", () => {
  it("reads a table and an optional paper", () => {
    expect(isJobCommand("compare-fill")).toBe(true);
    expect(parseJobArgs(["compare-fill", "Gas twins"])).toEqual({ ok: true, command: { kind: "compare-fill", table: "Gas twins" } });
    expect(parseJobArgs(["compare-fill", "tbl-1234", "aaaa"])).toEqual({ ok: true, command: { kind: "compare-fill", table: "tbl-1234", paper: "aaaa" } });
    for (const args of [["compare-fill"], ["compare-fill", "a", "b", "c"], ["compare-fill", "a", ""]]) {
      expect(parseJobArgs(args), args.join(" ")).toMatchObject({ ok: false });
    }
  });

  it("finds a table by id, the start of its id or its name, and says when it fits none or several", () => {
    expect(findComparison(tables, "tbl-1234")).toMatchObject({ ok: true, value: { name: "Gas twins" } });
    expect(findComparison(tables, "gas twins")).toMatchObject({ ok: true, value: { id: "tbl-1234" } });
    expect(findComparison(tables, "tbl-5")).toMatchObject({ ok: true, value: { id: "tbl-5678" } });
    expect(findComparison(tables, "tbl")).toMatchObject({ ok: false });
    expect(findComparison(tables, "tbl-")).toMatchObject({ ok: false, text: "tbl- fits 2 comparison tables. Give its id." });
    expect(findComparison(tables, "Wind")).toMatchObject({ ok: false, text: "No comparison table Wind. `comparisons` lists them." });
  });

  it("asks Kowhai to fill the whole table or one row, and says the job waits in line", async () => {
    const whole = await run(["compare-fill", "Gas twins"], { ok: true, taskId: "queued-3", place: 2 });
    expect(whole.sent).toEqual([["jobs:compare-fill", { comparisonId: "tbl-1234" }]]);
    expect(whole.result.ok).toBe(true);
    expect(whole.result.text).toContain("Queued, number 2 in line");
    const row = await run(["compare-fill", "tbl-5678", "10.5555/salt"], { ok: false, message: "這篇論文不在比較表裡。" });
    expect(row.sent).toEqual([["jobs:compare-fill", { comparisonId: "tbl-5678", paperId: "aaaa-1111" }]]);
    expect(row.result).toEqual({ ok: false, text: "Not started. 這篇論文不在比較表裡。" });
    const unknown = await run(["compare-fill", "Wind"], undefined);
    expect(unknown.sent).toEqual([]);
    expect(unknown.result.ok).toBe(false);
  });
});
