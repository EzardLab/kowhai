import { collapseWhitespace } from "./quote";
import type { ContextMenuGroups } from "./view-menu";

export interface ReaderSelection {
  readonly text: string;
  readonly page: number;
}

export const askAboutSelectionLabel = "問 Claude";

interface Range {
  readonly pageIndex: number;
  readonly text: string;
}

function rangeFrom(value: unknown): Range | undefined {
  if (typeof value !== "object" || value === null || Reflect.get(value, "collapsed") === true) {
    return undefined;
  }
  const position: unknown = Reflect.get(value, "position");
  const pageIndex: unknown = typeof position === "object" && position !== null ? Reflect.get(position, "pageIndex") : undefined;
  const text: unknown = Reflect.get(value, "text");
  return typeof pageIndex === "number" && Number.isInteger(pageIndex) && pageIndex >= 0 && typeof text === "string" ? { pageIndex, text } : undefined;
}

export function selectionFromRanges(value: unknown): ReaderSelection | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const ranges = value.map(rangeFrom);
  if (ranges.length === 0 || ranges.some((range) => range === undefined)) {
    return undefined;
  }
  const [first, second] = ranges.filter((range): range is Range => range !== undefined).sort((one, other) => one.pageIndex - other.pageIndex);
  if (first === undefined) {
    return undefined;
  }
  const text = collapseWhitespace(second === undefined ? first.text : `${first.text} ${second.text}`);
  return text === "" ? undefined : { text, page: first.pageIndex };
}

export function withAskItem(groups: ContextMenuGroups, selection: ReaderSelection | undefined, onAsk: ((selection: ReaderSelection) => void) | undefined): ContextMenuGroups {
  if (selection === undefined || onAsk === undefined) {
    return groups;
  }
  return [
    [
      {
        label: askAboutSelectionLabel,
        onCommand: () => {
          onAsk(selection);
        },
      },
    ],
    ...groups,
  ];
}
