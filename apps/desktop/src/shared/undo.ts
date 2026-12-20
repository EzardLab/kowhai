export type UndoNewsKind = "done" | "undone" | "redone";

export interface UndoNews {
  readonly serial: number;
  readonly kind: UndoNewsKind;
  readonly label: string;
  readonly parts: readonly string[];
}

export interface UndoState {
  readonly undo: string | null;
  readonly redo: string | null;
  readonly news: UndoNews | null;
}

export interface UndoBridge {
  readonly undo: () => Promise<UndoState>;
  readonly redo: () => Promise<UndoState>;
  readonly state: () => Promise<UndoState>;
  readonly onChanged: (listener: (state: UndoState) => void) => () => void;
}

export const undoChannels = {
  undo: "undo:run",
  redo: "redo:run",
  state: "undo:state",
  changed: "undo:changed",
} as const;

export const emptyUndoState: UndoState = { undo: null, redo: null, news: null };

const longestLabel = 200;
const mostParts = 100;
const newsKinds: readonly unknown[] = ["done", "undone", "redone"];

const isLabel = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= longestLabel;

const isLabelOrNull = (value: unknown): value is string | null => value === null || isLabel(value);

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isUndoNews(value: unknown): value is UndoNews {
  if (!isRecord(value)) {
    return false;
  }
  const serial: unknown = Reflect.get(value, "serial");
  const parts: unknown = Reflect.get(value, "parts");
  return (
    typeof serial === "number" &&
    Number.isInteger(serial) &&
    serial > 0 &&
    newsKinds.includes(Reflect.get(value, "kind")) &&
    isLabel(Reflect.get(value, "label")) &&
    Array.isArray(parts) &&
    parts.length <= mostParts &&
    parts.every((part) => isLabel(part))
  );
}

export function isUndoState(value: unknown): value is UndoState {
  if (!isRecord(value)) {
    return false;
  }
  const news: unknown = Reflect.get(value, "news");
  return isLabelOrNull(Reflect.get(value, "undo")) && isLabelOrNull(Reflect.get(value, "redo")) && (news === null || isUndoNews(news));
}

export function newsMessage(news: UndoNews): string {
  switch (news.kind) {
    case "done":
      return `已${news.label}`;
    case "undone":
      return `已復原：${news.label}`;
    case "redone":
      return `已重做：${news.label}`;
  }
}

export function newsAction(news: UndoNews): "undo" | "redo" {
  return news.kind === "undone" ? "redo" : "undo";
}

export function menuLabel(action: "undo" | "redo", label: string | null): string {
  const verb = action === "undo" ? "復原" : "重做";
  return label === null ? verb : `${verb}「${label}」`;
}
