import { useCallback, useEffect, useState } from "react";
import type { SummaryReport } from "../../shared/summaries";

export interface WriteSummaryState {
  readonly running: string | null;
  readonly report: SummaryReport | null;
  readonly error: string | null;
  readonly write: (paperId: string) => Promise<void>;
  readonly cancel: () => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useWriteSummary(): WriteSummaryState {
  const [running, setRunning] = useState<string | null>(null);
  const [report, setReport] = useState<SummaryReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      window.kowhai.summaries
        .running()
        .then((paperId) => {
          if (active) {
            setRunning(paperId);
          }
        })
        .catch(() => undefined);
    };
    load();
    const stop = window.kowhai.library.onChanged((change) => {
      if (change.parts.includes("jobs")) {
        load();
      }
    });
    return () => {
      active = false;
      stop();
    };
  }, []);

  const write = useCallback(async (paperId: string) => {
    setRunning(paperId);
    setReport(null);
    setError(null);
    try {
      setReport(await window.kowhai.summaries.write(paperId));
    } catch (reason) {
      setError(message(reason));
    } finally {
      setRunning(null);
    }
  }, []);

  const cancel = useCallback(async () => {
    try {
      await window.kowhai.summaries.cancel();
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  return { running, report, error, write, cancel };
}
