import { describe, expect, it } from "vitest";
import type { TaskRecord } from "../../shared/tasks";
import { jobStatus, queuedLine, sameTopic, topicSearches } from "./job-status";

const task = (overrides: Partial<TaskRecord>): TaskRecord => ({
  id: "a",
  kind: "extract-claims",
  state: "succeeded",
  subject: "Loop twin",
  startedAt: "2026-12-20T09:00:00.000Z",
  proposed: 0,
  waiting: 0,
  ...overrides,
});

describe("jobStatus", () => {
  const tasks = [
    task({ id: "done", paperId: "p1" }),
    task({ id: "q", state: "queued", place: 2, paperId: "p2" }),
    task({ id: "r", state: "running", paperId: "p1" }),
  ];

  it("finds the queued or running job for one target, and nothing for a finished one", () => {
    expect(jobStatus(tasks, (each) => each.paperId === "p1")).toEqual({ kind: "running", id: "r" });
    expect(jobStatus(tasks, (each) => each.paperId === "p2")).toEqual({ kind: "queued", id: "q", place: 2 });
    expect(jobStatus(tasks, (each) => each.paperId === "p3")).toBeNull();
    expect(jobStatus([task({ paperId: "p1" })], (each) => each.paperId === "p1")).toBeNull();
  });

  it("says the place in the queue", () => {
    expect(queuedLine(2)).toBe("排隊中，第 2 位。前面的 AI 工作結束後就會開始。");
  });
});

describe("topicSearches", () => {
  it("keeps the queued and running searches on a topic, not the related-paper ones or other kinds", () => {
    const tasks = [
      task({ id: "t", kind: "find-papers", state: "running", subject: "loop twins" }),
      task({ id: "r", kind: "find-papers", state: "queued", place: 1, paperId: "p1" }),
      task({ id: "c", state: "running" }),
      task({ id: "old", kind: "find-papers" }),
      task({ id: "next", kind: "find-papers", state: "queued", place: 2, subject: "reactor" }),
    ];
    expect(topicSearches(tasks).map((each) => each.id)).toEqual(["t", "next"]);
  });

  it("matches a topic whatever its case and spaces", () => {
    expect(sameTopic(" Loop   twins", "loop twins")).toBe(true);
    expect(sameTopic("loop twins", "loop twin")).toBe(false);
  });
});
