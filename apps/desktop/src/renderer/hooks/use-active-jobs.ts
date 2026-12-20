import { useCallback, useEffect, useState } from "react";
import type { TaskRecord } from "../../shared/tasks";
import { isActive } from "../tasks/job-status";

export interface ActiveJobsState {
  readonly active: readonly TaskRecord[];
  readonly stop: (id: string) => Promise<void>;
}

export function useActiveJobs(): ActiveJobsState {
  const [active, setActive] = useState<readonly TaskRecord[]>([]);

  useEffect(() => {
    let live = true;
    let loads = 0;
    const load = (): void => {
      loads += 1;
      const thisLoad = loads;
      window.kowhai.tasks
        .list()
        .then((tasks) => {
          if (live && thisLoad === loads) {
            setActive(tasks.filter(isActive));
          }
        })
        .catch(() => undefined);
    };
    load();
    const stopTasks = window.kowhai.tasks.onChanged(load);
    const stopLibrary = window.kowhai.library.onChanged((change) => {
      if (change.parts.includes("jobs")) {
        load();
      }
    });
    return () => {
      live = false;
      stopTasks();
      stopLibrary();
    };
  }, []);

  const stop = useCallback(async (id: string) => {
    await window.kowhai.tasks.stop(id);
  }, []);

  return { active, stop };
}
