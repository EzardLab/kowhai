import { useEffect, useState } from "react";
import type { WaitingSummary } from "../../shared/summaries";

export interface WaitingSummariesState {
  readonly summaries: readonly WaitingSummary[] | null;
  readonly error: string | null;
}

export function useWaitingSummaries(): WaitingSummariesState {
  const [state, setState] = useState<WaitingSummariesState>({ summaries: null, error: null });
  useEffect(() => {
    let latest = 0;
    const load = (): void => {
      latest += 1;
      const asked = latest;
      window.kowhai.summaries.waiting().then(
        (summaries) => {
          if (asked === latest) {
            setState({ summaries, error: null });
          }
        },
        (reason: unknown) => {
          if (asked === latest) {
            setState((current) => ({ summaries: current.summaries, error: reason instanceof Error ? reason.message : String(reason) }));
          }
        },
      );
    };
    load();
    const stop = window.kowhai.library.onChanged(load);
    return () => {
      latest = -1;
      stop();
    };
  }, []);
  return state;
}
