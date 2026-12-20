import { useCallback, useEffect, useState } from "react";
import type { TaskRecord } from "../../shared/tasks";

const partsShown: readonly string[] = ["jobs", "claims", "paperCandidates", "collectionSuggestions", "removalSuggestions", "papers"];

export interface TasksState {
  readonly tasks: readonly TaskRecord[] | null;
  readonly error: string | null;
  readonly stop: (id: string) => Promise<void>;
  readonly stopAll: () => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useTasks(): TasksState {
  const [tasks, setTasks] = useState<readonly TaskRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let loads = 0;
    const load = (): void => {
      loads += 1;
      const thisLoad = loads;
      window.kowhai.tasks
        .list()
        .then((loaded) => {
          if (active && thisLoad === loads) {
            setTasks(loaded);
            setError(null);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(message(reason));
          }
        });
    };
    const unsubscribe = window.kowhai.library.onChanged((change) => {
      if (change.parts.some((part) => partsShown.includes(part))) {
        load();
      }
    });
    const stopTasks = window.kowhai.tasks.onChanged(load);
    load();
    return () => {
      active = false;
      unsubscribe();
      stopTasks();
    };
  }, []);

  const stop = useCallback(async (id: string) => {
    try {
      await window.kowhai.tasks.stop(id);
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  const stopAll = useCallback(async () => {
    try {
      await window.kowhai.tasks.stopAll();
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  return { tasks, error, stop, stopAll };
}
