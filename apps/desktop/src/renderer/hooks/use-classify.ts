import { useCallback, useEffect, useState } from "react";
import type { ClassifyOutcome, ClassifySuggestion } from "../../shared/classify";

export interface FolderSuggestions {
  readonly suggestions: readonly ClassifySuggestion[] | null;
  readonly error: string | null;
  readonly accept: (suggestionIds: readonly string[]) => Promise<boolean>;
  readonly reject: (suggestionId: string, reason: string) => Promise<boolean>;
}

export function useClassify(): FolderSuggestions {
  const [suggestions, setSuggestions] = useState<readonly ClassifySuggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSuggestions(await window.kowhai.classify.pending());
    } catch (reason) {
      setError(String(reason));
    }
  }, []);

  useEffect(() => {
    const classify = window.kowhai.classify;
    let active = true;
    const load = (): void => {
      classify
        .pending()
        .then((loaded) => {
          if (active) {
            setSuggestions(loaded);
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
    async (outcomes: () => Promise<readonly ClassifyOutcome[]>): Promise<boolean> => {
      try {
        const results = await outcomes();
        const failure = results.flatMap((result) => (result.ok ? [] : [result.message]))[0];
        setError(failure ?? null);
        await refresh();
        return failure === undefined;
      } catch (reason) {
        setError(String(reason));
        return false;
      }
    },
    [refresh],
  );

  const accept = useCallback(
    (suggestionIds: readonly string[]) =>
      settle(async () => {
        const results: ClassifyOutcome[] = [];
        for (const id of suggestionIds) {
          results.push(await window.kowhai.classify.accept(id));
        }
        return results;
      }),
    [settle],
  );
  const reject = useCallback((suggestionId: string, reason: string) => settle(async () => [await window.kowhai.classify.reject(suggestionId, reason)]), [settle]);

  return { suggestions, error, accept, reject };
}
