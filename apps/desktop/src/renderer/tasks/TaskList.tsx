import { useState } from "react";
import type { TaskRecord } from "../../shared/tasks";
import { useNow } from "../hooks/use-now";
import type { TasksState } from "../hooks/use-tasks";
import { Button } from "../ui";
import { activeCount, groupTasks, kindName, listTitle, resultLine, stateName, stopAllQuestion, timeLine, type TaskFilter } from "./tasks-view";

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
      {task.state === "running" || task.state === "queued" ? (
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

interface TaskListProps extends TasksState {
  readonly filter: TaskFilter;
  readonly onOpenResults: (task: TaskRecord) => void;
}

function StopAll({ count, onStopAll }: { readonly count: number; readonly onStopAll: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button size="sm" data-testid="tasks-stop-all" onClick={() => { setAsking(true); }}>
        全部停止
      </Button>
    );
  }
  return (
    <div className="tasks-stop-all" role="alertdialog" aria-label="全部停止" data-testid="tasks-stop-all-ask">
      <span>{stopAllQuestion(count)}</span>
      <Button
        size="sm"
        variant="danger"
        data-testid="tasks-stop-all-confirm"
        onClick={() => {
          setAsking(false);
          onStopAll();
        }}
      >
        全部停止
      </Button>
      <Button size="sm" variant="quiet" data-testid="tasks-stop-all-cancel" onClick={() => { setAsking(false); }}>
        取消
      </Button>
    </div>
  );
}

export function TaskList({ tasks, error, stop, stopAll, filter, onOpenResults }: TaskListProps) {
  const now = useNow();
  const groups = groupTasks(tasks ?? [], filter, now);
  const active = activeCount(tasks ?? []);
  return (
    <div className="tasks-body">
      <div className="tasks-head">
        <h1 className="text-title" data-testid="tasks-title">
          {listTitle(filter)}
        </h1>
        {active === 0 ? null : <StopAll count={active} onStopAll={() => void stopAll()} />}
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
                  onOpenResults(task);
                }}
                onStop={() => void stop(task.id)}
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
  );
}
