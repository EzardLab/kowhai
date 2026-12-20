import type { ReactNode } from "react";
import type { ReviewPaper } from "../../shared/review";
import type { TaskRecord } from "../../shared/tasks";
import { reviewProgress } from "../review/review-view";
import { papersByProgress, samePlace, type TaskPlace, type Waiting } from "./task-places";
import { filterOptions } from "./tasks-view";

interface TaskQueueProps {
  readonly waiting: Waiting;
  readonly tasks: readonly TaskRecord[];
  readonly place: TaskPlace | null;
  readonly onPick: (place: TaskPlace) => void;
}

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div>
      <h2 className="text-label">{title}</h2>
      <ul>{children}</ul>
    </div>
  );
}

export function TaskQueue({ waiting, tasks, place, onPick }: TaskQueueProps) {
  const { waiting: open, done } = papersByProgress(waiting.papers);
  const item = (label: string, count: number, to: TaskPlace, testId: string, filter?: string) => (
    <li key={to.kind === "paper" ? to.paperId : label}>
      <button
        type="button"
        className="review-queue-item"
        aria-current={place !== null && samePlace(place, to) ? "true" : undefined}
        data-testid={testId}
        data-filter={filter}
        data-waiting={to.kind !== "tasks" && count > 0}
        title={label}
        onClick={() => {
          onPick(to);
        }}
      >
        <span className="review-queue-label">{label}</span>
        <span className="review-queue-count">{count}</span>
      </button>
    </li>
  );
  const paperItem = (paper: ReviewPaper) => item(paper.title, reviewProgress(paper).pending, { kind: "paper", paperId: paper.id }, "review-paper-tab");
  return (
    <nav className="review-queue" aria-label="任務分類" data-testid="review-queue">
      <Group title="等你確認">
        {item("資料夾變更", waiting.folders, { kind: "folders" }, "review-tab-folders")}
        {item("找到的論文", waiting.found, { kind: "found" }, "review-tab-found")}
        {item("AI 摘要", waiting.summaries, { kind: "summaries" }, "review-tab-summaries")}
        {open.map(paperItem)}
      </Group>
      <Group title="所有任務">
        {filterOptions(tasks).map((option) => item(option.label, option.count, { kind: "tasks", filter: option.id }, "tasks-filter", option.id))}
      </Group>
      {done.length === 0 ? null : <Group title="處理過的論點">{done.map(paperItem)}</Group>}
    </nav>
  );
}
