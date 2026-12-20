import { useCallback, useEffect, useState } from "react";
import type { CompareFillStart, ComparisonFill } from "../../shared/comparisons";

export interface ComparisonFills {
  readonly fills: readonly ComparisonFill[];
  readonly fill: (comparisonId: string, paperId?: string) => Promise<CompareFillStart>;
  readonly stop: (taskId: string) => Promise<void>;
}

export function useComparisonFills(): ComparisonFills {
  const [fills, setFills] = useState<readonly ComparisonFill[]>([]);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    let loads = 0;
    const load = (): void => {
      loads += 1;
      const thisLoad = loads;
      window.kowhai.comparisons
        .filling()
        .then((next) => {
          if (live && thisLoad === loads) {
            setFills(next);
          }
        })
        .catch(() => undefined);
    };
    load();
    const stopTasks = window.kowhai.tasks.onChanged(load);
    return () => {
      live = false;
      stopTasks();
    };
  }, [round]);

  const fill = useCallback(async (comparisonId: string, paperId?: string): Promise<CompareFillStart> => {
    try {
      return await window.kowhai.comparisons.fill(paperId === undefined ? { comparisonId } : { comparisonId, paperId });
    } catch (reason) {
      return { ok: false, message: String(reason) };
    } finally {
      setRound((current) => current + 1);
    }
  }, []);

  const stop = useCallback(async (taskId: string): Promise<void> => {
    await window.kowhai.tasks.stop(taskId);
    setRound((current) => current + 1);
  }, []);

  return { fills, fill, stop };
}
