import { useCallback, useEffect, useState } from "react";
import type { ExtractClaimsReport } from "../../shared/claims";

export interface ExtractClaimsState {
  readonly running: string | null;
  readonly report: ExtractClaimsReport | null;
  readonly error: string | null;
  readonly extract: (paperId: string) => Promise<void>;
  readonly cancel: () => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useExtractClaims(): ExtractClaimsState {
  const [running, setRunning] = useState<string | null>(null);
  const [report, setReport] = useState<ExtractClaimsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      window.kowhai.claims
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

  const extract = useCallback(async (paperId: string) => {
    setRunning(paperId);
    setReport(null);
    setError(null);
    try {
      setReport(await window.kowhai.claims.extract(paperId));
    } catch (reason) {
      setError(message(reason));
    } finally {
      setRunning(null);
    }
  }, []);

  const cancel = useCallback(async () => {
    try {
      await window.kowhai.claims.cancel();
    } catch (reason) {
      setError(message(reason));
    }
  }, []);

  return { running, report, error, extract, cancel };
}
