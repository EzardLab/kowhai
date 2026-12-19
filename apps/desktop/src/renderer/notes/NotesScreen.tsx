import { listPapers } from "@kowhai/core";
import { useState } from "react";
import { useLibraryDoc } from "../hooks/use-library-doc";
import { readerJumps } from "../reader/reader-jump";
import { EmptyState } from "../shell/EmptyState";
import { PanelHandle } from "../shell/PanelHandle";
import { Button } from "../ui";
import { classes } from "../ui/classes";
import { NoPaperChosen, NotePane } from "./NotePane";
import { paperByline } from "./notes-model";
import "./notes.css";

export const ownerId = "owner";

export interface NotesScreenProps {
  readonly onOpenLibrary: () => void;
  readonly onOpenReader: () => void;
}

export function NotesScreen({ onOpenLibrary, onOpenReader }: NotesScreenProps) {
  const { library, error, generation } = useLibraryDoc();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (library === null) {
    return (
      <section className="screen notes-screen" aria-label="筆記" data-testid="notes-screen" data-state="loading">
        <p className="notes-loading">正在載入書庫⋯</p>
      </section>
    );
  }

  const papers = listPapers(library);
  const selected = papers.find((paper) => paper.id === selectedId);

  return (
    <section className="screen notes-screen" aria-label="筆記" data-testid="notes-screen" data-state="ready">
      <nav className="notes-papers" aria-label="論文">
        <div className="screen-head">
          <h1 className="text-title">筆記</h1>
          <p className="screen-head-summary" data-testid="notes-summary">
            {papers.length === 0 ? "書庫還沒有論文" : `${String(papers.length)} 篇論文`}
          </p>
          {error === null ? null : (
            <p className="notes-error" role="alert" data-testid="notes-error">
              {error}
            </p>
          )}
        </div>
        <div className="notes-paper-list" data-testid="notes-paper-list">
          {papers.map((paper) => (
            <button
              type="button"
              key={paper.id}
              className={classes("notes-paper", paper.id === selectedId && "notes-paper-selected")}
              aria-pressed={paper.id === selectedId}
              data-testid="notes-paper"
              onClick={() => {
                setSelectedId(paper.id);
              }}
            >
              <span className="text-paper-title notes-paper-title">{paper.csl.title}</span>
              <span className="notes-paper-meta">{paperByline(paper)}</span>
            </button>
          ))}
        </div>
        <PanelHandle panel="notes-papers" />
      </nav>
      {papers.length === 0 ? (
        <div className="notes-empty">
          <EmptyState
            title="還沒有可以寫筆記的論文"
            testId="notes-empty"
            actions={
              <Button variant="primary" onClick={onOpenLibrary}>
                到書庫
              </Button>
            }
          >
            把論文加進書庫後，每篇論文都有一份筆記。
          </EmptyState>
        </div>
      ) : selected === undefined ? (
        <NoPaperChosen />
      ) : (
        <NotePane
          key={`${String(generation)}:${selected.id}`}
          library={library}
          paper={selected}
          viewerId={ownerId}
          onJump={(target) => {
            onOpenReader();
            readerJumps.request({
              paperId: selected.id,
              paperTitle: selected.csl.title,
              page: target.page,
              ...(target.annotationId === undefined ? {} : { annotationId: target.annotationId }),
            });
          }}
        />
      )}
    </section>
  );
}
