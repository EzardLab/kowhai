import { useState, type ReactNode } from "react";
import { classes } from "../ui/classes";
import { DragHandle } from "../ui/DragHandle";
import { IconButton } from "../ui/IconButton";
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
import { PopupMenu, type PopupMenuItem } from "./PopupMenu";
import { formatHiddenColumns, parseHiddenColumns, toggleColumn, type HiddenColumns } from "./shown-columns";

const widthsStorageKey = "kowhai.library.columns";
const hiddenStorageKey = "kowhai.library.hidden-columns";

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

function savedHidden(): HiddenColumns {
  try {
    return parseHiddenColumns(window.localStorage.getItem(hiddenStorageKey));
  } catch {
    return new Set();
  }
}

function saveHidden(hidden: HiddenColumns): void {
  try {
    window.localStorage.setItem(hiddenStorageKey, formatHiddenColumns(hidden));
  } catch {
    return;
  }
}

function columnChoices(hidden: HiddenColumns, onToggle: (column: ResizableColumn) => void): readonly PopupMenuItem[] {
  return columns.map(({ key, label, border }) =>
    border === undefined
      ? { id: key, label, checked: true, disabled: true, onSelect: () => undefined }
      : {
          id: key,
          label,
          checked: !hidden.has(border),
          onSelect: () => {
            onToggle(border);
          },
        },
  );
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
  return (
    <DragHandle
      className="library-column-handle"
      label={`調整${label}欄左邊的欄界`}
      hint="拖動調整欄寬，按兩下恢復預設寬度"
      testId={`library-resize-${column}`}
      smallest={minColumnWidth}
      value={widths[column]}
      grab={(handle) => {
        const measured = measureColumns(handle);
        return (by) => {
          const next = moveBorder(widths, measured, column, by);
          onResize(next);
          return next;
        };
      }}
      onRelease={saveWidths}
      onReset={() => {
        onResize({});
        saveWidths({});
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
  const [hidden, setHidden] = useState(savedHidden);
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const toggle = (column: ResizableColumn): void => {
    const next = toggleColumn(hidden, column);
    setHidden(next);
    saveHidden(next);
  };
  return (
    <div className="library-table" style={widthVariables(widths)} data-hidden={[...hidden].join(" ")}>
      <div
        className="library-line library-head"
        data-testid="library-columns"
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY });
        }}
      >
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
        <span className="library-cell-marks library-head-marks">
          <IconButton
            icon="viewOptions"
            label="選擇要顯示的欄位"
            hint="也可以在欄名上按右鍵"
            tone="quiet"
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            data-testid="library-choose-columns"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setMenu({ x: box.right, y: box.bottom });
            }}
          />
        </span>
      </div>
      {menu === null ? null : (
        <PopupMenu
          label="顯示的欄位"
          x={menu.x}
          y={menu.y}
          testId="library-columns-menu"
          items={columnChoices(hidden, toggle)}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
      {children}
    </div>
  );
}
