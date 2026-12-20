export type UndoNewsKind = "done" | "undone" | "redone" | "skipped";

export interface UndoNews {
  readonly serial: number;
  readonly kind: UndoNewsKind;
  readonly label: string;
  readonly parts: readonly string[];
  readonly step: number;
  readonly skipped: readonly string[];
}

export interface UndoState {
  readonly undo: string | null;
  readonly redo: string | null;
  readonly undoStep: number | null;
  readonly redoStep: number | null;
  readonly news: UndoNews | null;
}

export interface UndoRun extends UndoState {
  readonly ran: boolean;
}

export interface UndoBridge {
  readonly undo: (step?: number) => Promise<UndoRun>;
  readonly redo: (step?: number) => Promise<UndoRun>;
  readonly state: () => Promise<UndoState>;
  readonly onChanged: (listener: (state: UndoState) => void) => () => void;
}

export const undoChannels = {
  undo: "undo:run",
  redo: "redo:run",
  state: "undo:state",
  changed: "undo:changed",
} as const;

export const emptyUndoState: UndoState = { undo: null, redo: null, undoStep: null, redoStep: null, news: null };

const longestLabel = 200;
const mostParts = 100;
const newsKinds: readonly unknown[] = ["done", "undone", "redone", "skipped"];

const isLabel = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= longestLabel;

const isLabelOrNull = (value: unknown): value is string | null => value === null || isLabel(value);

export const isStepId = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

const isStepOrNull = (value: unknown): value is number | null => value === null || isStepId(value);

const isLabels = (value: unknown): value is readonly string[] => Array.isArray(value) && value.length <= mostParts && value.every((part) => isLabel(part));

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isUndoNews(value: unknown): value is UndoNews {
  if (!isRecord(value)) {
    return false;
  }
  const step: unknown = Reflect.get(value, "step");
  return (
    isStepId(Reflect.get(value, "serial")) &&
    newsKinds.includes(Reflect.get(value, "kind")) &&
    isLabel(Reflect.get(value, "label")) &&
    isLabels(Reflect.get(value, "parts")) &&
    (step === 0 || isStepId(step)) &&
    isLabels(Reflect.get(value, "skipped"))
  );
}

export function isUndoState(value: unknown): value is UndoState {
  if (!isRecord(value)) {
    return false;
  }
  const news: unknown = Reflect.get(value, "news");
  return (
    isLabelOrNull(Reflect.get(value, "undo")) &&
    isLabelOrNull(Reflect.get(value, "redo")) &&
    isStepOrNull(Reflect.get(value, "undoStep")) &&
    isStepOrNull(Reflect.get(value, "redoStep")) &&
    (news === null || isUndoNews(news))
  );
}

export function isUndoRun(value: unknown): value is UndoRun {
  return isUndoState(value) && typeof Reflect.get(value, "ran") === "boolean";
}

export function parseStepId(value: unknown): number | undefined | null {
  if (value === undefined) {
    return undefined;
  }
  return isStepId(value) ? value : null;
}

const touchedNote = "這篇論文之後加了內容";

function skippedNote(skipped: readonly string[]): string {
  return skipped.length === 0 ? "" : `（略過「${skipped.join("」「")}」：${touchedNote}）`;
}

export function newsMessage(news: UndoNews): string {
  switch (news.kind) {
    case "done":
      return `已${news.label}`;
    case "undone":
      return `已復原：${news.label}${skippedNote(news.skipped)}`;
    case "redone":
      return `已重做：${news.label}`;
    case "skipped":
      return `「${news.skipped.join("」「")}」無法復原：${touchedNote}`;
  }
}

export function newsAction(news: UndoNews): "undo" | "redo" | undefined {
  switch (news.kind) {
    case "undone":
      return "redo";
    case "skipped":
      return undefined;
    default:
      return "undo";
  }
}

export function goneMessage(action: "undo" | "redo", label: string): string {
  return `「${label}」已無法${action === "undo" ? "復原" : "重做"}`;
}

export function menuLabel(action: "undo" | "redo", label: string | null): string {
  const verb = action === "undo" ? "復原" : "重做";
  return label === null ? verb : `${verb}「${label}」`;
}
