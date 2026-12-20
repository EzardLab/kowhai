export type ResizableColumn = "pdf" | "author" | "year" | "venue";
export type ColumnKey = "title" | ResizableColumn;

export type ColumnWidths = Readonly<Partial<Record<ResizableColumn, number>>>;
export type MeasuredWidths = Readonly<Record<ColumnKey, number>>;

export const minColumnWidth = 40;
export const minTitleWidth = 120;
const maxColumnWidth = 4000;

export const resizableColumns: readonly ResizableColumn[] = ["pdf", "author", "year", "venue"];

function shownColumnBefore(measured: MeasuredWidths, right: ResizableColumn): ColumnKey {
  const before = resizableColumns.slice(0, resizableColumns.indexOf(right));
  return before.findLast((column) => measured[column] > 0) ?? "title";
}

export function moveBorder(widths: ColumnWidths, measured: MeasuredWidths, right: ResizableColumn, by: number): ColumnWidths {
  if (measured[right] === 0) {
    return widths;
  }
  const left = shownColumnBefore(measured, right);
  const next: Partial<Record<ResizableColumn, number>> = { ...widths };
  for (const column of resizableColumns) {
    if (measured[column] > 0) {
      next[column] = Math.round(measured[column]);
    }
  }
  const leftWidth = Math.round(measured[left]);
  const rightWidth = Math.round(measured[right]);
  const furthestLeft = Math.min(0, (left === "title" ? minTitleWidth : minColumnWidth) - leftWidth);
  const furthestRight = Math.max(0, rightWidth - minColumnWidth);
  const moved = Math.min(furthestRight, Math.max(furthestLeft, Math.round(by)));
  next[right] = rightWidth - moved;
  if (left !== "title") {
    next[left] = leftWidth + moved;
  }
  return next;
}

export function formatColumnWidths(widths: ColumnWidths): string {
  return resizableColumns
    .flatMap((column) => {
      const width = widths[column];
      return width === undefined ? [] : [`${column}:${width}`];
    })
    .join(",");
}

export function parseColumnWidths(saved: string | null): ColumnWidths {
  const widths: Partial<Record<ResizableColumn, number>> = {};
  for (const entry of (saved ?? "").split(",")) {
    const [name, size] = entry.split(":");
    const column = resizableColumns.find((each) => each === name);
    const width = Number(size);
    if (column !== undefined && Number.isInteger(width) && width >= minColumnWidth && width <= maxColumnWidth) {
      widths[column] = width;
    }
  }
  return widths;
}
