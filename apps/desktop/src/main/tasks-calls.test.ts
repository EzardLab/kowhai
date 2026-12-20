import { addPaper, createComparison, ensureMember, finishJob, openLibrary, proposeClaims, proposeComparisonCells, proposeSummary, rejectClaim, startJob, verifySummary, type Library, type Member, type NewJob, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isTaskList } from "../shared/tasks";
import { listTasks, taskProblem, tasksStopAllCall, tasksStopCall } from "./tasks-calls";

function must<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function setup(): { readonly library: Library; readonly owner: Member; readonly paperId: string; readonly start: (job: NewJob) => string } {
  let id = 0;
  let second = 0;
  const library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 19, 9, 0, (second += 1))).toISOString(),
  });
  const owner = must(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paperId = must(addPaper(library, owner.id, { csl: { type: "article-journal", title: "Loop twin" } })).id;
  return { library, owner, paperId, start: (job) => must(startJob(library, owner.id, job)).id };
}

describe("listTasks", () => {
  it("lists every job newest first with its status", () => {
    const { library, paperId, start } = setup();
    const cutOff = start({ kind: "find-papers", paperIds: [], topic: "cut off" });
    const done = start({ kind: "classify", paperIds: [paperId] });
    must(finishJob(library, done, { outcome: "succeeded" }));
    const failed = start({ kind: "extract-claims", paperIds: [paperId] });
    must(finishJob(library, failed, { outcome: "failed", summary: "timeout" }));
    const stopped = start({ kind: "find-papers", paperIds: [], topic: "stopped" });
    must(finishJob(library, stopped, { outcome: "cancelled" }));
    const live = start({ kind: "find-papers", paperIds: [], topic: "loop twins" });

    const tasks = listTasks(library, { active: [], runningJobs: [live] });
    expect(tasks.map((task) => [task.id, task.state])).toEqual([
      [live, "running"],
      [stopped, "cancelled"],
      [failed, "failed"],
      [done, "succeeded"],
      [cutOff, "unfinished"],
    ]);
    expect(tasks[0]?.subject).toBe("loop twins");
    expect(tasks[0]?.paperId).toBeUndefined();
    expect(tasks[2]).toMatchObject({ subject: "Loop twin", paperId, problem: "超過時間沒有完成，已停止。" });
    expect(isTaskList(tasks)).toBe(true);
  });

  it("counts what a job proposed and how much of it still waits for a person", () => {
    const { library, owner, paperId, start } = setup();
    const job = start({ kind: "extract-claims", paperIds: [paperId] });
    const claim = { page: 0, quote: { exact: "q", prefix: "", suffix: "" }, quoteCheck: "matched" as const };
    const [first] = must(proposeClaims(library, { jobId: job, paperId, claims: [{ ...claim, text: "one" }, { ...claim, text: "two" }] }));
    must(finishJob(library, job, { outcome: "succeeded" }));
    if (first === undefined) {
      throw new Error("Expected a claim");
    }
    must(rejectClaim(library, first, owner, "not useful"));
    expect(listTasks(library, { active: [], runningJobs: [] })[0]).toMatchObject({ proposed: 2, waiting: 1 });
  });

  it("puts queued jobs and jobs not yet in the library first, with their place", () => {
    const { library, paperId, start } = setup();
    const live = start({ kind: "find-papers", paperIds: [], topic: "loop twins" });
    const queuedAt = "2026-12-19T10:00:00.000Z";
    const tasks = listTasks(library, {
      runningJobs: [live],
      active: [
        { id: "queued-1", kind: "find-papers", subject: "loop twins", queuedAt, state: "running", jobId: live },
        { id: "queued-2", kind: "extract-claims", subject: "Loop twin", paperId, queuedAt, state: "running" },
        { id: "queued-3", kind: "find-papers", subject: "reactor sensors", queuedAt, state: "queued", place: 1 },
      ],
    });
    expect(tasks.map((task) => [task.id, task.state, task.place])).toEqual([
      ["queued-2", "running", undefined],
      ["queued-3", "queued", 1],
      [live, "running", undefined],
    ]);
    expect(tasks[0]).toMatchObject({ subject: "Loop twin", paperId, startedAt: queuedAt, proposed: 0, waiting: 0 });
    expect(isTaskList(tasks)).toBe(true);
  });
});

describe("tasksStopCall", () => {
  it("stops every AI job through one call", () => {
    const call = tasksStopAllCall({ stopAll: () => 4 });
    expect(call.channel).toBe("tasks:stop-all");
    expect(call.parse(null)).toBe(true);
  });

  it("takes only a non-empty task id", () => {
    const call = tasksStopCall({ cancel: () => true });
    expect(call.channel).toBe("tasks:stop");
    expect(call.parse("queued-1")).toBe("queued-1");
    expect(call.parse("")).toBeUndefined();
    expect(call.parse(3)).toBeUndefined();
  });

  it("counts a summary job's summary, waiting until a person confirms it", () => {
    const { library, owner, paperId, start } = setup();
    const job = start({ kind: "summarize", paperIds: [paperId] });
    const summary = must(proposeSummary(library, { jobId: job, paperId, text: "One. Two. Three." }));
    must(finishJob(library, job, { outcome: "succeeded" }));
    expect(listTasks(library, { active: [], runningJobs: [] })[0]).toMatchObject({ kind: "summarize", proposed: 1, waiting: 1 });
    must(verifySummary(library, summary, owner));
    expect(listTasks(library, { active: [], runningJobs: [] })[0]).toMatchObject({ proposed: 1, waiting: 0 });
  });
  it("counts the cells a compare job filled in, waiting until a person confirms them", () => {
    const { library, owner, paperId, start } = setup();
    const table = must(createComparison(library, owner.id, { name: "Gas dispersion", paperIds: [paperId], questions: ["One", "Two", "Three", "Four", "Five", "Six"] }));
    const job = start({ kind: "compare", paperIds: [paperId], topic: table.name });
    const quote = { exact: "q", prefix: "", suffix: "" };
    const cells = table.questions.map((question) => ({ paperId, questionId: question.id, text: "answer", page: 0, quote }));
    must(proposeComparisonCells(library, { jobId: job, comparisonId: table.id, cells }));
    must(finishJob(library, job, { outcome: "succeeded" }));
    expect(listTasks(library, { active: [], runningJobs: [] })[0]).toMatchObject({ kind: "compare", proposed: 6, waiting: 6 });
  });
});

describe("taskProblem", () => {
  it("explains a stored failure, and shows an unknown one as it is", () => {
    expect(taskProblem("bad-papers: papers: expected array")).toContain("回覆格式不對");
    expect(taskProblem("claude-error: Please log in: /login")).toBe("Claude Code 回報錯誤：Please log in: /login");
    expect(taskProblem("No paper p1")).toBe("No paper p1");
    expect(taskProblem(undefined)).toBe("沒有留下失敗的原因。");
    expect(taskProblem("no-support")).toContain("找不到出處");
  });
});

describe("isTaskList", () => {
  it("refuses an unknown status or a bad count", () => {
    const task = { id: "a", kind: "classify", state: "succeeded", subject: "", startedAt: "2026-12-19T09:00:00.000Z", proposed: 0, waiting: 0 };
    expect(isTaskList([task])).toBe(true);
    expect(isTaskList([{ ...task, state: "paused" }])).toBe(false);
    expect(isTaskList([{ ...task, waiting: -1 }])).toBe(false);
    expect(isTaskList([{ ...task, state: "queued", place: 2 }])).toBe(true);
    expect(isTaskList([{ ...task, state: "queued", place: "2" }])).toBe(false);
    expect(isTaskList(null)).toBe(false);
  });
});
