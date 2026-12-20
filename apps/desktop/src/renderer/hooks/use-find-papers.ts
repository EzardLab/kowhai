import { useCallback, useEffect, useState } from "react";
import type { CandidateOutcome, FindPapersReport, PaperCandidateView } from "../../shared/find-papers";
import type { TaskRecord } from "../../shared/tasks";
import { topicSearches } from "../tasks/job-status";
import { useActiveJobs } from "./use-active-jobs";

export interface FindPapersState {
  readonly candidates: readonly PaperCandidateView[] | null;
  readonly searches: readonly TaskRecord[];
  readonly report: FindPapersReport | null;
  readonly error: string | null;
  readonly start: (topic: string) => Promise<void>;
  readonly stop: (id: string) => Promise<void>;
  readonly confirm: (candidateId: string) => Promise<boolean>;
  readonly reject: (candidateId: string, reason: string) => Promise<boolean>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useFindPapers(): FindPapersState {
  const [candidates, setCandidates] = useState<readonly PaperCandidateView[] | null>(null);
  const jobs = useActiveJobs();
  const stopJob = jobs.stop;
  const [report, setReport] = useState<FindPapersReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setCandidates(await window.kowhai.findPapers.candidates());
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  useEffect(() => {
    const bridge = window.kowhai.findPapers;
    let active = true;
    const load = (): void => {
      bridge
        .candidates()
        .then((loaded) => {
          if (active) {
            setCandidates(loaded);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(message(reason));
          }
        });
    };
    load();
    const stop = window.kowhai.library.onChanged(load);
    return () => {
      active = false;
      stop();
    };
  }, []);

  const start = useCallback(
    async (topic: string) => {
      setError(null);
      setReport(null);
      try {
        setReport(await window.kowhai.findPapers.start(topic));
      } catch (reason) {
        setError(message(reason));
      } finally {
        await refresh();
      }
    },
    [refresh],
  );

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

  const settle = useCallback(
    async (outcome: Promise<CandidateOutcome>): Promise<boolean> => {
      try {
        const result = await outcome;
        setError(result.ok ? null : result.message);
        await refresh();
        return result.ok;
      } catch (reason) {
        setError(message(reason));
        return false;
      }
    },
    [refresh],
  );

  const confirm = useCallback((candidateId: string) => settle(window.kowhai.findPapers.confirm(candidateId)), [settle]);
  const reject = useCallback((candidateId: string, reason: string) => settle(window.kowhai.findPapers.reject(candidateId, reason)), [settle]);

  return { candidates, searches: topicSearches(jobs.active), report, error, start, stop, confirm, reject };
}
