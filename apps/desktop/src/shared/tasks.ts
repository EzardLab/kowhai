export const taskKinds = ["find-papers", "extract-claims", "classify", "summarize", "compare"] as const;
export const taskStates = ["queued", "running", "succeeded", "failed", "cancelled", "unfinished"] as const;

export type TaskKind = (typeof taskKinds)[number];
export type TaskState = (typeof taskStates)[number];

export interface TaskRecord {
  readonly id: string;
  readonly kind: TaskKind;
  readonly state: TaskState;
  readonly subject: string;
  readonly paperId?: string;
  readonly startedAt: string;
  readonly finishedAt?: string;
  readonly proposed: number;
  readonly waiting: number;
  readonly problem?: string;
  readonly place?: number;
}

export interface TasksBridge {
  readonly list: () => Promise<readonly TaskRecord[]>;
  readonly stop: (id: string) => Promise<boolean>;
  readonly stopAll: () => Promise<number>;
  readonly onChanged: (listener: () => void) => () => void;
}

export const tasksChannel = "tasks:list";
export const tasksStopChannel = "tasks:stop";
export const tasksStopAllChannel = "tasks:stop-all";
export const tasksChangedChannel = "tasks:changed";

export function parseTaskId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isOneOf(values: readonly unknown[], value: unknown): boolean {
  return values.includes(value);
}

export function isTaskRecord(value: unknown): value is TaskRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const text = (key: string): boolean => typeof Reflect.get(value, key) === "string";
  const optionalText = (key: string): boolean => Reflect.get(value, key) === undefined || text(key);
  return (
    text("id") &&
    isOneOf(taskKinds, Reflect.get(value, "kind")) &&
    isOneOf(taskStates, Reflect.get(value, "state")) &&
    text("subject") &&
    optionalText("paperId") &&
    text("startedAt") &&
    optionalText("finishedAt") &&
    isCount(Reflect.get(value, "proposed")) &&
    isCount(Reflect.get(value, "waiting")) &&
    optionalText("problem") &&
    (Reflect.get(value, "place") === undefined || isCount(Reflect.get(value, "place")))
  );
}

export function isTaskList(value: unknown): value is readonly TaskRecord[] {
  return Array.isArray(value) && value.every(isTaskRecord);
}
