import { useCallback, useEffect, useState } from "react";
import type { SyncOverview } from "../../shared/bridge";

const clockTickMs = 15_000;

export interface SyncOverviewState {
  readonly overview: SyncOverview | null;
  readonly now: number;
  readonly error: string | null;
  readonly setAutoSync: (on: boolean) => void;
}

export function useSyncOverview(): SyncOverviewState {
  const [overview, setOverview] = useState<SyncOverview | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = window.kowhai.sync;
    let active = true;
    const stop = sync.onChanged((next) => {
      setOverview(next);
      setNow(Date.now());
    });
    sync
      .overview()
      .then((loaded) => {
        if (active) {
          setOverview(loaded);
        }
      })
      .catch((reason: unknown) => {
        setError(String(reason));
      });
    const timer = setInterval(() => {
      setNow(Date.now());
    }, clockTickMs);
    return () => {
      active = false;
      stop();
      clearInterval(timer);
    };
  }, []);

  const setAutoSync = useCallback((on: boolean) => {
    setOverview((current) => (current === null ? current : { ...current, autoSync: on }));
    window.kowhai.sync
      .setAutoSync(on)
      .then(setOverview)
      .catch((reason: unknown) => {
        setError(String(reason));
      });
  }, []);

  return { overview, now, error, setAutoSync };
}
