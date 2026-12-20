import { useCallback, useState } from "react";
import type { SummaryReport } from "../../shared/summaries";
import { jobStatus, type JobStatus } from "../tasks/job-status";
import { useActiveJobs } from "./use-active-jobs";

export interface WriteSummaryState {
  readonly status: (paperId: string) => JobStatus | null;
  readonly reports: ReadonlyMap<string, SummaryReport>;
  readonly error: string | null;
  readonly write: (paperId: string) => Promise<void>;
  readonly stop: (id: string) => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useWriteSummary(): WriteSummaryState {
  const { active, stop: stopJob } = useActiveJobs();
  const [reports, setReports] = useState<ReadonlyMap<string, SummaryReport>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const status = useCallback((paperId: string) => jobStatus(active, (task) => task.kind === "summarize" && task.paperId === paperId), [active]);

  const write = useCallback(async (paperId: string) => {
    setReports((current) => {
      const next = new Map(current);
      next.delete(paperId);
      return next;
    });
    setError(null);
    try {
      const report = await window.kowhai.summaries.write(paperId);
      setReports((current) => new Map(current).set(paperId, report));
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  const stop = useCallback(
    async (id: string) => {
      try {
        await stopJob(id);
      } catch (reason) {
        setError(message(reason));
      }
    },
    [stopJob],
  );

  return { status, reports, error, write, stop };
}
