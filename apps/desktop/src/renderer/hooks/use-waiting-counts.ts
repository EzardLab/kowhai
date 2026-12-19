import { useEffect, useState } from "react";
import { groupCandidates } from "../find-papers/find-papers-view";
import { pendingTotal } from "../review/review-view";

export interface WaitingCounts {
  readonly review: number;
  readonly findPapers: number;
}

async function countWaiting(): Promise<WaitingCounts> {
  const { review, classify, findPapers } = window.kowhai;
  const [papers, folders, candidates] = await Promise.all([review.list(), classify.pending(), findPapers.candidates()]);
  return { review: pendingTotal(papers) + folders.length, findPapers: groupCandidates(candidates).pending.length };
}

export function useWaitingCounts(): WaitingCounts {
  const [counts, setCounts] = useState<WaitingCounts>({ review: 0, findPapers: 0 });
  useEffect(() => {
    let latest = 0;
    const load = (): void => {
      latest += 1;
      const asked = latest;
      countWaiting()
        .then((loaded) => {
          if (asked === latest) {
            setCounts(loaded);
          }
        })
        .catch(() => undefined);
    };
    load();
    const stop = window.kowhai.library.onChanged(load);
    return () => {
      latest = -1;
      stop();
    };
  }, []);
  return counts;
}
