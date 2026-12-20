import type { ReactNode } from "react";
import { classes } from "../ui/classes";
import { Icon, ReaderMark } from "../ui";
import type { ColumnKey } from "./column-widths";
import { PaperTableFrame } from "./PaperTableFrame";
import type { LibraryPaper, PaperSort } from "./papers";
import { ReadingMark } from "./ReadingStatus";
import { readingOf } from "./reading-status";

function showWholeItem(item: HTMLElement | null): void {
  window.requestAnimationFrame(() => {
    item?.scrollIntoView({ block: "nearest" });
  });
}

export interface PaperTableProps {
  readonly papers: readonly LibraryPaper[];
  readonly noted: ReadonlySet<string>;
  readonly sort: PaperSort;
  readonly selectedId: string | null;
  readonly detail: ReactNode;
  readonly onSort: (key: ColumnKey) => void;
  readonly onSelect: (paper: LibraryPaper) => void;
  readonly onOpen: (paper: LibraryPaper) => void;
}

interface PaperLineProps {
  readonly paper: LibraryPaper;
  readonly hasNote: boolean;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly onOpen: () => void;
}

function PaperLine({ paper, hasNote, selected, onSelect, onOpen }: PaperLineProps) {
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
      onDoubleClick={onOpen}
    >
      <span className="library-cell library-cell-title" data-testid="library-row-title">
        {paper.title}
      </span>
      <span className="library-cell library-cell-meta library-cell-pdf" data-testid="library-row-pdf" data-pdf={paper.hasPdf}>
        {paper.hasPdf ? <span className="library-pdf">PDF</span> : "僅書目"}
      </span>
      <span className="library-cell library-cell-meta library-cell-author">{paper.shortAuthors ?? "作者不明"}</span>
      <span className="library-cell library-cell-meta library-cell-year">{paper.year ?? ""}</span>
      <span className="library-cell library-cell-meta library-cell-venue">{paper.venue ?? ""}</span>
      <span className="library-cell library-cell-marks">
        <ReadingMark status={readingOf(paper)} />
        {hasNote ? (
          <span className="library-note" role="img" aria-label="有筆記" title="有筆記" data-testid="library-row-note">
            <Icon name="note" size={14} />
          </span>
        ) : null}
        {paper.personCount > 0 ? <ReaderMark reader="person" label={String(paper.personCount)} /> : null}
        {paper.pendingCount > 0 ? <span className="library-pending">{paper.pendingCount}</span> : null}
      </span>
    </button>
  );
}

export function PaperTable({ papers, noted, sort, selectedId, detail, onSort, onSelect, onOpen }: PaperTableProps) {
  return (
    <PaperTableFrame sort={sort} onSort={onSort}>
      <div className="library-rows" data-testid="library-rows">
        {papers.map((paper) => (
          <div key={paper.id} ref={paper.id === selectedId ? showWholeItem : null} className="library-item">
            <PaperLine
              paper={paper}
              hasNote={noted.has(paper.id)}
              selected={paper.id === selectedId}
              onSelect={() => {
                onSelect(paper);
              }}
              onOpen={() => {
                onOpen(paper);
              }}
            />
            {paper.id === selectedId ? detail : null}
          </div>
        ))}
      </div>
    </PaperTableFrame>
  );
}
