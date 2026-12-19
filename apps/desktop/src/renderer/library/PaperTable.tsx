import type { ReactNode } from "react";
import { classes } from "../ui/classes";
import { ReaderMark } from "../ui";
import type { ColumnKey } from "./column-widths";
import { PaperTableFrame } from "./PaperTableFrame";
import type { LibraryPaper, PaperSort } from "./papers";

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
    <PaperTableFrame sort={sort} onSort={onSort}>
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
    </PaperTableFrame>
  );
}
