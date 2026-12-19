import { useState } from "react";
import type { TaskRecord } from "../../shared/tasks";
import { useNow } from "../hooks/use-now";
import { useTasks } from "../hooks/use-tasks";
import { Button } from "../ui";
import { filterOptions, groupTasks, kindName, resultLine, reviewScreen, stateName, timeLine, type TaskFilter } from "./tasks-view";
import "./tasks.css";

interface TaskItemProps {
  readonly task: TaskRecord;
  readonly now: Date;
  readonly onOpen: () => void;
  readonly onStop: () => void;
}

function TaskItem({ task, now, onOpen, onStop }: TaskItemProps) {
  return (
    <li className="tasks-item" data-testid="task-item" data-kind={task.kind} data-state={task.state}>
      <span className="tasks-state">{stateName(task.state)}</span>
      <div className="tasks-text">
        <div>
          <span className="tasks-kind">{kindName(task.kind)}</span>
          <strong data-testid="task-subject">{task.subject}</strong>
        </div>
        <div className="tasks-result" data-testid="task-result">
          {resultLine(task)}
        </div>
      </div>
      <span className="tasks-time">{timeLine(task, now)}</span>
      {task.state === "running" ? (
        <Button size="sm" data-testid="task-stop" onClick={onStop}>
          停止
        </Button>
      ) : null}
      {task.waiting > 0 ? (
        <Button size="sm" data-testid="task-review" onClick={onOpen}>
          去確認
        </Button>
      ) : null}
    </li>
  );
}

export function TasksScreen({ onOpen }: { readonly onOpen: (viewId: string) => void }) {
  const { tasks, error, stop } = useTasks();
  const now = useNow();
  const [filter, setFilter] = useState<TaskFilter>("all");
  const groups = groupTasks(tasks ?? [], filter, now);
  return (
    <section className="screen tasks-screen" aria-label="任務" data-testid="tasks-screen">
      <div className="tasks-body">
        <h1 className="text-title">任務</h1>
        <div className="tasks-filters" role="group" aria-label="狀態">
          {filterOptions(tasks ?? []).map((option) => (
            <button
              key={option.id}
              type="button"
              className="tasks-filter"
              aria-pressed={option.id === filter}
              data-testid="tasks-filter"
              data-filter={option.id}
              onClick={() => {
                setFilter(option.id);
              }}
            >
              {option.label} <span className="tasks-filter-count">{option.count}</span>
            </button>
          ))}
        </div>
        {error === null ? null : (
          <p className="tasks-error" role="alert" data-testid="tasks-error">
            {error}
          </p>
        )}
        {groups.map((group) => (
          <section key={group.title} className="tasks-group" aria-label={group.title} data-testid="task-group">
            <h2>{group.title}</h2>
            <ul>
              {group.tasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  now={now}
                  onOpen={() => {
                    onOpen(reviewScreen(task.kind));
                  }}
                  onStop={() => void stop(task.kind)}
                />
              ))}
            </ul>
          </section>
        ))}
        {tasks === null || groups.length > 0 ? null : (
          <p className="tasks-empty" data-testid="tasks-empty">
            {tasks.length === 0 ? "還沒有任務。請 AI 找論文或擷取論點後，會列在這裡。" : "沒有這種狀態的任務。"}
          </p>
        )}
      </div>
    </section>
  );
}
