import { useCallback, useEffect, useState } from "react";
import type { ReviewOutcome, ReviewPaper } from "../../shared/review";

export interface ReviewList {
  readonly papers: readonly ReviewPaper[] | null;
  readonly error: string | null;
  readonly confirm: (claimId: string, text?: string) => Promise<boolean>;
  readonly reject: (claimId: string, reason: string) => Promise<boolean>;
}

export function useReview(): ReviewList {
  const [papers, setPapers] = useState<readonly ReviewPaper[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setPapers(await window.kowhai.review.list());
    } catch (reason) {
      setError(String(reason));
    }
  }, []);

  useEffect(() => {
    const review = window.kowhai.review;
    let active = true;
    const load = (): void => {
      review
        .list()
        .then((loaded) => {
          if (active) {
            setPapers(loaded);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(String(reason));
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

  const settle = useCallback(
    async (outcome: Promise<ReviewOutcome>): Promise<boolean> => {
      try {
        const result = await outcome;
        setError(result.ok ? null : result.message);
        await refresh();
        return result.ok;
      } catch (reason) {
        setError(String(reason));
        return false;
      }
    },
    [refresh],
  );

  const confirm = useCallback((claimId: string, text?: string) => settle(window.kowhai.review.confirm(claimId, text)), [settle]);
  const reject = useCallback((claimId: string, reason: string) => settle(window.kowhai.review.reject(claimId, reason)), [settle]);

  return { papers, error, confirm, reject };
}
