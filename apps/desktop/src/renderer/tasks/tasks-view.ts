import type { TaskKind, TaskRecord, TaskState } from "../../shared/tasks";
import { queuedLine } from "./job-status";

export type TaskFilter = "all" | TaskState;

export interface FilterOption {
  readonly id: TaskFilter;
  readonly label: string;
  readonly count: number;
}

export interface TaskGroup {
  readonly title: string;
  readonly tasks: readonly TaskRecord[];
}

const kindNames: Readonly<Record<TaskKind, string>> = {
  "find-papers": "找論文",
  "extract-claims": "擷取論點",
  classify: "整理資料夾",
  summarize: "寫摘要",
  compare: "填比較表",
};

const units: Readonly<Record<TaskKind, string>> = {
  "find-papers": "篇論文",
  "extract-claims": "則論點",
  classify: "個資料夾建議",
  summarize: "份摘要",
  compare: "格答案",
};

const stateNames: Readonly<Record<TaskState, string>> = {
  queued: "排隊中",
  running: "進行中",
  succeeded: "已完成",
  failed: "失敗",
  cancelled: "已停止",
  unfinished: "沒有完成",
};

const stateOrder: readonly TaskState[] = ["running", "queued", "succeeded", "failed", "cancelled", "unfinished"];

export function activeCount(tasks: readonly TaskRecord[]): number {
  return tasks.filter((task) => task.state === "running" || task.state === "queued").length;
}

export function stopAllQuestion(count: number): string {
  return `要停止全部 ${String(count)} 個 AI 工作嗎？排隊中的不會開始，進行中的會中止，已經提出的結果會留著。`;
}

export function kindName(kind: TaskKind): string {
  return kindNames[kind];
}

export function stateName(state: TaskState): string {
  return stateNames[state];
}

export function filterOptions(tasks: readonly TaskRecord[]): readonly FilterOption[] {
  return [
    { id: "all", label: "全部", count: tasks.length },
    ...stateOrder.map((state) => ({ id: state, label: stateNames[state], count: tasks.filter((task) => task.state === state).length })),
  ];
}

export function listTitle(filter: TaskFilter): string {
  return filter === "all" ? "所有任務" : stateNames[filter];
}

export function railTasks(tasks: readonly TaskRecord[], waiting: number): { readonly tip?: string; readonly count?: number } {
  const running = tasks.filter((task) => task.state === "running").length;
  const queued = tasks.filter((task) => task.state === "queued").length;
  const notes = [
    ...(waiting === 0 ? [] : [`${String(waiting)} 個等你確認`]),
    ...(running === 0 ? [] : [`${String(running)} 個進行中`]),
    ...(queued === 0 ? [] : [`${String(queued)} 個排隊中`]),
  ];
  return { ...(notes.length === 0 ? {} : { tip: notes.join("，") }), ...(waiting === 0 ? {} : { count: waiting }) };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function dayName(startedAt: string, now: Date): string {
  const day = new Date(startedAt);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day.toDateString() === now.toDateString()) {
    return "今天";
  }
  if (day.toDateString() === yesterday.toDateString()) {
    return "昨天";
  }
  return `${String(day.getFullYear())}/${pad(day.getMonth() + 1)}/${pad(day.getDate())}`;
}

export function groupTasks(tasks: readonly TaskRecord[], filter: TaskFilter, now: Date): readonly TaskGroup[] {
  const groups = new Map<string, TaskRecord[]>();
  const shown = tasks.filter((task) => filter === "all" || task.state === filter);
  const add = (title: string, task: TaskRecord): void => {
    const group = groups.get(title);
    if (group === undefined) {
      groups.set(title, [task]);
    } else {
      group.push(task);
    }
  };
  const queued = shown.filter((each) => each.state === "queued").sort((one, other) => (one.place ?? 0) - (other.place ?? 0));
  for (const task of [...shown.filter((each) => each.state === "running"), ...queued]) {
    add("正在進行", task);
  }
  for (const task of shown.filter((each) => each.state !== "running" && each.state !== "queued")) {
    add(dayName(task.startedAt, now), task);
  }
  return [...groups].map(([title, grouped]) => ({ title, tasks: grouped }));
}

export function resultLine(task: TaskRecord): string {
  switch (task.state) {
    case "queued":
      return queuedLine(task.place ?? 1);
    case "running":
      return task.kind === "find-papers" ? "AI 正在搜尋與查詢論文。" : "AI 正在讀論文。";
    case "failed":
      return task.problem ?? "";
    case "cancelled":
      return "在完成前停止了。";
    case "unfinished":
      return "Kowhai 可能中途關閉，或它在另一台電腦上執行。";
    case "succeeded": {
      if (task.proposed === 0) {
        return "沒有新的結果。";
      }
      const waiting = task.waiting === 0 ? "都處理過了" : `${String(task.waiting)} 個等你確認`;
      return `AI 提出 ${String(task.proposed)} ${units[task.kind]}，${waiting}。`;
    }
  }
}

function duration(from: number, to: number): string {
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  return seconds < 60 ? `${String(seconds)} 秒` : `${String(Math.round(seconds / 60))} 分鐘`;
}

export function timeLine(task: TaskRecord, now: Date): string {
  const start = new Date(task.startedAt);
  const clock = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
  if (task.finishedAt !== undefined) {
    return `${clock} · 花了 ${duration(start.getTime(), Date.parse(task.finishedAt))}`;
  }
  if (task.state === "queued") {
    return `${clock} 加入佇列`;
  }
  return task.state === "running" ? `${clock} 開始 · 已 ${duration(start.getTime(), now.getTime())}` : `${clock} 開始`;
}
