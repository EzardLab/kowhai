import { useRef, useState, type ReactNode } from "react";
import { classes } from "../ui/classes";
import {
  formatColumnWidths,
  minColumnWidth,
  moveBorder,
  parseColumnWidths,
  resizableColumns,
  type ColumnKey,
  type ColumnWidths,
  type MeasuredWidths,
  type ResizableColumn,
} from "./column-widths";
import type { PaperSort } from "./papers";

const widthsStorageKey = "kowhai.library.columns";
const keyboardStep = 10;

const columns: readonly { readonly key: ColumnKey; readonly label: string; readonly border?: ResizableColumn }[] = [
  { key: "title", label: "標題" },
  { key: "pdf", label: "PDF", border: "pdf" },
  { key: "author", label: "作者", border: "author" },
  { key: "year", label: "年份", border: "year" },
  { key: "venue", label: "期刊", border: "venue" },
];

const directionWord = { asc: "由小到大", desc: "由大到小" } as const;
const pdfDirectionWord = { asc: "僅書目的在前", desc: "有 PDF 的在前" } as const;
const arrow = { asc: "↑", desc: "↓" } as const;

function savedWidths(): ColumnWidths {
  try {
    return parseColumnWidths(window.localStorage.getItem(widthsStorageKey));
  } catch {
    return {};
  }
}

function saveWidths(widths: ColumnWidths): void {
  try {
    window.localStorage.setItem(widthsStorageKey, formatColumnWidths(widths));
  } catch {
    return;
  }
}

function widthVariables(widths: ColumnWidths): Readonly<Record<`--library-${string}`, string>> {
  const variables: Record<`--library-${string}`, string> = {};
  for (const column of resizableColumns) {
    const width = widths[column];
    if (width !== undefined) {
      variables[`--library-${column}`] = `${width}px`;
    }
  }
  return variables;
}

function measureColumns(handle: HTMLElement): MeasuredWidths {
  const head = handle.closest(".library-head");
  const width = (column: ColumnKey): number => head?.querySelector(`[data-column="${column}"]`)?.getBoundingClientRect().width ?? 0;
  return { title: width("title"), pdf: width("pdf"), author: width("author"), year: width("year"), venue: width("venue") };
}

interface Drag {
  readonly fromX: number;
  readonly widths: ColumnWidths;
  readonly measured: MeasuredWidths;
  readonly latest: ColumnWidths | null;
}

function ColumnHandle({
  column,
  label,
  widths,
  onResize,
}: {
  readonly column: ResizableColumn;
  readonly label: string;
  readonly widths: ColumnWidths;
  readonly onResize: (widths: ColumnWidths) => void;
}) {
  const dragRef = useRef<Drag | null>(null);
  return (
    <span
      className="library-column-handle"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={`調整${label}欄左邊的欄界`}
      aria-valuemin={minColumnWidth}
      aria-valuenow={widths[column]}
      title="拖動調整欄寬，按兩下恢復預設寬度"
      data-testid={`library-resize-${column}`}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = { fromX: event.clientX, widths, measured: measureColumns(event.currentTarget), latest: null };
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (drag === null || (drag.latest === null && event.clientX === drag.fromX)) {
          return;
        }
        const latest = moveBorder(drag.widths, drag.measured, column, event.clientX - drag.fromX);
        dragRef.current = { ...drag, latest };
        onResize(latest);
      }}
      onLostPointerCapture={() => {
        const latest = dragRef.current?.latest ?? null;
        dragRef.current = null;
        if (latest !== null) {
          saveWidths(latest);
        }
      }}
      onDoubleClick={() => {
        onResize({});
        saveWidths({});
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
          return;
        }
        event.preventDefault();
        const next = moveBorder(widths, measureColumns(event.currentTarget), column, event.key === "ArrowLeft" ? -keyboardStep : keyboardStep);
        onResize(next);
        saveWidths(next);
      }}
    />
  );
}

export interface PaperTableFrameProps {
  readonly sort: PaperSort;
  readonly onSort: (key: ColumnKey) => void;
  readonly children: ReactNode;
}

export function PaperTableFrame({ sort, onSort, children }: PaperTableFrameProps) {
  const [widths, setWidths] = useState(savedWidths);
  return (
    <div className="library-table" style={widthVariables(widths)}>
      <div className="library-line library-head" data-testid="library-columns">
        {columns.map((column) => {
          const active = sort.key === column.key;
          const words = column.key === "pdf" ? pdfDirectionWord : directionWord;
          return (
            <div key={column.key} className={classes("library-head-cell", `library-head-cell-${column.key}`)} data-column={column.key}>
              {column.border === undefined ? null : <ColumnHandle column={column.border} label={column.label} widths={widths} onResize={setWidths} />}
              <button
                type="button"
                className={classes("library-sort", active && "library-sort-active")}
                aria-pressed={active}
                aria-label={active ? `依${column.label}排序，${words[sort.direction]}` : `依${column.label}排序`}
                data-testid={`library-sort-${column.key}`}
                data-direction={active ? sort.direction : "none"}
                onClick={() => {
                  onSort(column.key);
                }}
              >
                {column.label}
                <span className="library-sort-arrow" aria-hidden="true">
                  {active ? arrow[sort.direction] : ""}
                </span>
              </button>
            </div>
          );
        })}
        <span className="library-cell-marks" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}
