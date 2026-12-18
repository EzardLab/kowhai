import type { ReactNode } from "react";
import { classes } from "../ui/classes";
import { ReaderMark } from "../ui";
import type { LibraryPaper, PaperSort, SortKey } from "./papers";

type ColumnKey = Exclude<SortKey, "added">;

const columns: readonly { readonly key: ColumnKey; readonly label: string }[] = [
  { key: "title", label: "標題" },
  { key: "pdf", label: "PDF" },
  { key: "author", label: "作者" },
  { key: "year", label: "年份" },
  { key: "venue", label: "期刊" },
];

const directionWord = { asc: "由小到大", desc: "由大到小" } as const;
const pdfDirectionWord = { asc: "僅書目的在前", desc: "有 PDF 的在前" } as const;
const arrow = { asc: "↑", desc: "↓" } as const;

function showWholeItem(item: HTMLElement | null): void {
  window.requestAnimationFrame(() => {
    item?.scrollIntoView({ block: "nearest" });
  });
}

export interface PaperTableProps {
  readonly papers: readonly LibraryPaper[];
  readonly sort: PaperSort;
  readonly selectedId: string | null;
  readonly detail: ReactNode;
  readonly onSort: (key: ColumnKey) => void;
  readonly onSelect: (paper: LibraryPaper) => void;
}

function PaperLine({ paper, selected, onSelect }: { readonly paper: LibraryPaper; readonly selected: boolean; readonly onSelect: () => void }) {
  return (
    <button
      type="button"
      className={classes("library-line", selected && "library-line-selected")}
      aria-expanded={selected}
      title={`${paper.title}\n${paper.authors}`}
      data-testid="library-row"
      data-paper-id={paper.id}
      draggable
      onClick={(event) => {
        onSelect();
        showWholeItem(event.currentTarget.parentElement);
      }}
    >
      <span className="library-cell library-cell-title" data-testid="library-row-title">
        {paper.title}
      </span>
      <span className="library-cell library-cell-meta" data-testid="library-row-pdf" data-pdf={paper.hasPdf}>
        {paper.hasPdf ? <span className="library-pdf">PDF</span> : "僅書目"}
      </span>
      <span className="library-cell library-cell-meta">{paper.shortAuthors ?? "作者不明"}</span>
      <span className="library-cell library-cell-meta library-cell-year">{paper.year ?? ""}</span>
      <span className="library-cell library-cell-meta library-cell-venue">{paper.venue ?? ""}</span>
      <span className="library-cell library-cell-marks">
        {paper.personCount > 0 ? <ReaderMark reader="person" label={String(paper.personCount)} /> : null}
        {paper.pendingCount > 0 ? <span className="library-pending">{paper.pendingCount}</span> : null}
      </span>
    </button>
  );
}

export function PaperTable({ papers, sort, selectedId, detail, onSort, onSelect }: PaperTableProps) {
  return (
    <div className="library-table">
      <div className="library-line library-head" data-testid="library-columns">
        {columns.map((column) => {
          const active = sort.key === column.key;
          const words = column.key === "pdf" ? pdfDirectionWord : directionWord;
          return (
            <button
              key={column.key}
              type="button"
              className={classes("library-sort", `library-sort-${column.key}`, active && "library-sort-active")}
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
          );
        })}
        <span className="library-cell-marks" aria-hidden="true" />
      </div>
      <div className="library-rows" data-testid="library-rows">
        {papers.map((paper) => (
          <div key={paper.id} className="library-item">
            <PaperLine
              paper={paper}
              selected={paper.id === selectedId}
              onSelect={() => {
                onSelect(paper);
              }}
            />
            {paper.id === selectedId ? detail : null}
          </div>
        ))}
      </div>
    </div>
  );
}
