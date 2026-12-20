import type { TaskRecord } from "../../shared/tasks";

export type JobStatus = { readonly kind: "running"; readonly id: string } | { readonly kind: "queued"; readonly id: string; readonly place: number };

export function isActive(task: TaskRecord): boolean {
  return task.state === "running" || task.state === "queued";
}

export function statusOf(task: TaskRecord): JobStatus | null {
  if (task.state === "running") {
    return { kind: "running", id: task.id };
  }
  return task.state === "queued" ? { kind: "queued", id: task.id, place: task.place ?? 1 } : null;
}

export function jobStatus(tasks: readonly TaskRecord[], match: (task: TaskRecord) => boolean): JobStatus | null {
  const found = tasks.filter((task) => isActive(task) && match(task));
  const running = found.find((task) => task.state === "running");
  const first = running ?? found[0];
  return first === undefined ? null : statusOf(first);
}

export function queuedLine(place: number): string {
  return `排隊中，第 ${String(place)} 位。前面的 AI 工作結束後就會開始。`;
}

export function topicSearches(tasks: readonly TaskRecord[]): readonly TaskRecord[] {
  return tasks.filter((task) => task.kind === "find-papers" && task.paperId === undefined && isActive(task));
}

export function sameTopic(one: string, other: string): boolean {
  const clean = (text: string): string => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase();
  return clean(one) === clean(other);
}
