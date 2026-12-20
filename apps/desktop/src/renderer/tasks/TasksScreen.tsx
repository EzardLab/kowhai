import { useState } from "react";
import { FoundPapers } from "../find-papers/FoundPapers";
import { groupCandidates } from "../find-papers/find-papers-view";
import { useClassify } from "../hooks/use-classify";
import { useFindPapers } from "../hooks/use-find-papers";
import { useReview } from "../hooks/use-review";
import { useTasks } from "../hooks/use-tasks";
import { useWaitingSummaries } from "../hooks/use-waiting-summaries";
import { readerJumps } from "../reader/reader-jump";
import { FolderSuggestions } from "../review/FolderSuggestions";
import { PaperClaims } from "../review/PaperClaims";
import { WaitingSummaries } from "../summary/WaitingSummaries";
import { TaskList } from "./TaskList";
import { allTasks, askedPlaces, firstPlace, placeAfterClaims, resultPlace, type TaskPlace } from "./task-places";
import { TaskQueue } from "./TaskQueue";
import "./tasks.css";

export function TasksScreen({ onOpenReader }: { readonly onOpenReader: () => void }) {
  const tasks = useTasks();
  const review = useReview();
  const folders = useClassify();
  const found = useFindPapers();
  const summaries = useWaitingSummaries();
  const [place, setPlace] = useState<TaskPlace | null>(() => askedPlaces.pending());
  const papers = review.papers ?? [];
  const waiting = {
    folders: folders.suggestions?.length ?? 0,
    found: groupCandidates(found.candidates ?? []).pending.length,
    summaries: summaries.summaries?.length ?? 0,
    papers,
  };
  const loaded =
    (review.papers !== null || review.error !== null) &&
    (folders.suggestions !== null || folders.error !== null) &&
    (found.candidates !== null || found.error !== null) &&
    (summaries.summaries !== null || summaries.error !== null);
  if (place === null && loaded) {
    setPlace(firstPlace(waiting));
  }

  const taskList = (shown: TaskPlace) => (
    <TaskList
      {...tasks}
      filter={shown.kind === "tasks" ? shown.filter : "all"}
      onOpenResults={(task) => {
        setPlace(resultPlace(task));
      }}
    />
  );

  const content = () => {
    switch (place?.kind) {
      case undefined:
        return <p className="k-list-meta">載入中…</p>;
      case "folders":
        return <FolderSuggestions {...folders} />;
      case "found":
        return <FoundPapers {...found} />;
      case "summaries":
        return <WaitingSummaries {...summaries} />;
      case "tasks":
        return taskList(place);
      case "paper": {
        const paper = papers.find((each) => each.id === place.paperId);
        if (paper === undefined) {
          return loaded ? taskList(allTasks) : <p className="k-list-meta">載入中…</p>;
        }
        const next = placeAfterClaims(waiting);
        return (
          <PaperClaims
            paper={paper}
            error={review.error}
            confirm={review.confirm}
            reject={review.reject}
            onOpenPage={(claim) => {
              askedPlaces.request({ kind: "paper", paperId: paper.id });
              onOpenReader();
              readerJumps.request({ paperId: paper.id, paperTitle: paper.title, page: claim.page - 1 });
            }}
            onNext={
              next === null
                ? null
                : () => {
                    setPlace(next);
                  }
            }
          />
        );
      }
    }
  };

  return (
    <section className="screen review-screen" aria-label="任務" data-testid="tasks-screen">
      <div className="review-layout">
        <TaskQueue waiting={waiting} tasks={tasks.tasks ?? []} place={place} onPick={setPlace} />
        <div className="review-main">{content()}</div>
      </div>
    </section>
  );
}
