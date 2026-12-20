import { resizableColumns, type ResizableColumn } from "./column-widths";

export type HiddenColumns = ReadonlySet<ResizableColumn>;

export function formatHiddenColumns(hidden: HiddenColumns): string {
  return resizableColumns.filter((column) => hidden.has(column)).join(",");
}

export function parseHiddenColumns(saved: string | null): HiddenColumns {
  const names = new Set((saved ?? "").split(","));
  return new Set(resizableColumns.filter((column) => names.has(column)));
}

export function toggleColumn(hidden: HiddenColumns, column: ResizableColumn): HiddenColumns {
  const next = new Set(hidden);
  if (!next.delete(column)) {
    next.add(column);
  }
  return next;
}
