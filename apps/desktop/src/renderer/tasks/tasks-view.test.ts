import { describe, expect, it } from "vitest";
import type { TaskRecord } from "../../shared/tasks";
import { activeCount, filterOptions, groupTasks, kindName, railTasks, resultLine, stopAllQuestion, timeLine } from "./tasks-view";

const now = new Date(2026, 11, 19, 14, 34);

function at(day: number, hour: number, minute: number, second = 0): string {
  return new Date(2026, 11, day, hour, minute, second).toISOString();
}

const task = (overrides: Partial<TaskRecord>): TaskRecord => ({
  id: "a",
  kind: "extract-claims",
  state: "succeeded",
  subject: "Loop twin",
  startedAt: at(19, 9, 5),
  proposed: 0,
  waiting: 0,
  ...overrides,
});

describe("task list", () => {
  const tasks = [
    task({ id: "today" }),
    task({ id: "live", state: "running", startedAt: at(18, 23, 59) }),
    task({ id: "yesterday", state: "failed", startedAt: at(18, 17, 0) }),
    task({ id: "older", startedAt: at(3, 8, 0) }),
    task({ id: "later", state: "queued", place: 2, startedAt: at(19, 14, 0) }),
    task({ id: "next", state: "queued", place: 1, startedAt: at(19, 14, 1) }),
  ];

  it("puts running tasks first, then the rest by day", () => {
    expect(groupTasks(tasks, "all", now).map((group) => [group.title, group.tasks.map((each) => each.id)])).toEqual([
      ["正在進行", ["live", "next", "later"]],
      ["今天", ["today"]],
      ["昨天", ["yesterday"]],
      ["2026/12/03", ["older"]],
    ]);
  });

  it("shows only the chosen status", () => {
    expect(groupTasks(tasks, "failed", now).map((group) => group.title)).toEqual(["昨天"]);
    expect(groupTasks(tasks, "cancelled", now)).toEqual([]);
  });

  it("counts every status, also the empty ones", () => {
    expect(filterOptions(tasks).map((option) => `${option.label} ${String(option.count)}`)).toEqual(["全部 6", "進行中 1", "排隊中 2", "已完成 2", "失敗 1", "已停止 0", "沒有完成 0"]);
  });

  it("counts the running and queued jobs that 全部停止 would stop, and asks before it does", () => {
    expect(activeCount(tasks)).toBe(3);
    expect(activeCount([task({})])).toBe(0);
    expect(stopAllQuestion(3)).toBe("要停止全部 3 個 AI 工作嗎？排隊中的不會開始，進行中的會中止，已經提出的結果會留著。");
  });

  it("counts what waits on the rail icon and tells what runs in its tip", () => {
    expect(railTasks(tasks, 4)).toEqual({ tip: "4 個等你確認，1 個進行中，2 個排隊中", count: 4 });
    expect(railTasks(tasks.slice(0, 4), 0)).toEqual({ tip: "1 個進行中" });
    expect(railTasks([task({})], 0)).toEqual({});
  });
});

describe("task text", () => {
  it("says what came out of each task", () => {
    expect(resultLine(task({ proposed: 7, waiting: 5 }))).toBe("AI 提出 7 則論點，5 個等你確認。");
    expect(resultLine(task({ kind: "find-papers", proposed: 3 }))).toBe("AI 提出 3 篇論文，都處理過了。");
    expect(resultLine(task({ kind: "compare", proposed: 6, waiting: 2 }))).toBe("AI 提出 6 格答案，2 個等你確認。");
    expect(kindName("compare")).toBe("填比較表");
    expect(resultLine(task({ kind: "summarize", proposed: 1, waiting: 1 }))).toBe("AI 提出 1 份摘要，1 個等你確認。");
    expect(resultLine(task({}))).toBe("沒有新的結果。");
    expect(resultLine(task({ state: "failed", problem: "Claude Code 意外結束。" }))).toBe("Claude Code 意外結束。");
    expect(resultLine(task({ state: "unfinished" }))).toContain("中途關閉");
    expect(resultLine(task({ state: "queued", place: 3 }))).toBe("排隊中，第 3 位。前面的 AI 工作結束後就會開始。");
  });

  it("gives the start time and how long it took, or has run so far", () => {
    expect(timeLine(task({ finishedAt: at(19, 9, 5, 42) }), now)).toBe("09:05 · 花了 42 秒");
    expect(timeLine(task({ finishedAt: at(19, 9, 8, 10) }), now)).toBe("09:05 · 花了 3 分鐘");
    expect(timeLine(task({ state: "running", startedAt: at(19, 14, 30) }), now)).toBe("14:30 開始 · 已 4 分鐘");
    expect(timeLine(task({ state: "unfinished" }), now)).toBe("09:05 開始");
    expect(timeLine(task({ state: "queued", startedAt: at(19, 14, 30) }), now)).toBe("14:30 加入佇列");
  });
});
