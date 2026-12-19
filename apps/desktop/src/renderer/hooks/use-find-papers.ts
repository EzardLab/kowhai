import { useCallback, useEffect, useState } from "react";
import type { CandidateOutcome, FindPapersReport, PaperCandidateView } from "../../shared/find-papers";

export interface FindPapersState {
  readonly candidates: readonly PaperCandidateView[] | null;
  readonly running: boolean;
  readonly report: FindPapersReport | null;
  readonly error: string | null;
  readonly start: (topic: string) => Promise<void>;
  readonly cancel: () => Promise<void>;
  readonly confirm: (candidateId: string) => Promise<boolean>;
  readonly reject: (candidateId: string, reason: string) => Promise<boolean>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useFindPapers(): FindPapersState {
  const [candidates, setCandidates] = useState<readonly PaperCandidateView[] | null>(null);
  const [running, setRunning] = useState(false);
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
      bridge
        .running()
        .then((busy) => {
          if (active) {
            setRunning(busy);
          }
        })
        .catch(() => undefined);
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
      setRunning(true);
      setError(null);
      setReport(null);
      try {
        setReport(await window.kowhai.findPapers.start(topic));
      } catch (reason) {
        setError(message(reason));
      } finally {
        setRunning(false);
        await refresh();
      }
    },
    [refresh],
  );

  const cancel = useCallback(async () => {
    try {
      await window.kowhai.findPapers.cancel();
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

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

  return { candidates, running, report, error, start, cancel, confirm, reject };
}
