import { useEffect, useState } from "react";
import { groupCandidates } from "../find-papers/find-papers-view";
import { waitingTotal } from "../tasks/task-places";

async function countWaiting(): Promise<number> {
  const { review, classify, findPapers, summaries } = window.kowhai;
  const [papers, folders, candidates, waitingSummaries] = await Promise.all([review.list(), classify.pending(), findPapers.candidates(), summaries.waiting()]);
  return waitingTotal({ papers, folders: folders.length, found: groupCandidates(candidates).pending.length, summaries: waitingSummaries.length });
}

export function useWaitingCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let latest = 0;
    const load = (): void => {
      latest += 1;
      const asked = latest;
      countWaiting()
        .then((loaded) => {
          if (asked === latest) {
            setCount(loaded);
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
  return count;
}
