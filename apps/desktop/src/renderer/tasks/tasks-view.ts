import type { TaskKind, TaskRecord, TaskState } from "../../shared/tasks";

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
  summarize: "項結果",
  compare: "格答案",
};

const stateNames: Readonly<Record<TaskState, string>> = {
  running: "進行中",
  succeeded: "已完成",
  failed: "失敗",
  cancelled: "已停止",
  unfinished: "沒有完成",
};

const stateOrder: readonly TaskState[] = ["running", "succeeded", "failed", "cancelled", "unfinished"];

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
  const notes = [...(waiting === 0 ? [] : [`${String(waiting)} 個等你確認`]), ...(running === 0 ? [] : [`${String(running)} 個進行中`])];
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
  for (const task of shown.filter((each) => each.state === "running")) {
    add("正在進行", task);
  }
  for (const task of shown.filter((each) => each.state !== "running")) {
    add(dayName(task.startedAt, now), task);
  }
  return [...groups].map(([title, grouped]) => ({ title, tasks: grouped }));
}

export function resultLine(task: TaskRecord): string {
  switch (task.state) {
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
  return task.state === "running" ? `${clock} 開始 · 已 ${duration(start.getTime(), now.getTime())}` : `${clock} 開始`;
}
