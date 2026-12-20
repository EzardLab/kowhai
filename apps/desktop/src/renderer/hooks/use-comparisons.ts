import { useCallback, useEffect, useState } from "react";
import {
  comparisonParts,
  type ComparisonAction,
  type ComparisonExportFormat,
  type ComparisonExportOutcome,
  type ComparisonOutcome,
  type ComparisonSummary,
  type ComparisonTable,
} from "../../shared/comparisons";

export interface Comparisons {
  readonly tables: readonly ComparisonSummary[] | null;
  readonly table: ComparisonTable | null;
  readonly error: string | null;
  readonly change: (action: ComparisonAction) => Promise<ComparisonOutcome>;
  readonly exportTable: (format: ComparisonExportFormat) => Promise<ComparisonExportOutcome>;
}

interface Loaded {
  readonly tables: readonly ComparisonSummary[];
  readonly table: ComparisonTable | null;
}

async function load(selectedId: string | null): Promise<Loaded> {
  const bridge = window.kowhai.comparisons;
  const [tables, table] = await Promise.all([bridge.list(), selectedId === null ? Promise.resolve(null) : bridge.table(selectedId)]);
  return { tables, table };
}

export function useComparisons(selectedId: string | null): Comparisons {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    let loads = 0;
    const refresh = (): void => {
      loads += 1;
      const thisLoad = loads;
      load(selectedId).then(
        (next) => {
          if (active && thisLoad === loads) {
            setLoaded(next);
            setError(null);
          }
        },
        (reason: unknown) => {
          if (active) {
            setError(String(reason));
          }
        },
      );
    };
    const stop = window.kowhai.library.onChanged((change) => {
      if (change.parts.some((part) => comparisonParts.includes(part))) {
        refresh();
      }
    });
    refresh();
    return () => {
      active = false;
      stop();
    };
  }, [selectedId, round]);

  const change = useCallback(async (action: ComparisonAction): Promise<ComparisonOutcome> => {
    try {
      const outcome = await window.kowhai.comparisons.change(action);
      setError(outcome.ok ? null : outcome.message);
      setRound((current) => current + 1);
      return outcome;
    } catch (reason) {
      const message = String(reason);
      setError(message);
      return { ok: false, message };
    }
  }, []);

  const exportTable = useCallback(
    async (format: ComparisonExportFormat): Promise<ComparisonExportOutcome> => {
      if (selectedId === null) {
        return { kind: "cancelled" };
      }
      try {
        return await window.kowhai.comparisons.exportTable({ id: selectedId, format });
      } catch (reason) {
        return { kind: "failed", message: String(reason) };
      }
    },
    [selectedId],
  );

  const table = loaded !== null && loaded.table !== null && loaded.table.id === selectedId ? loaded.table : null;
  return { tables: loaded?.tables ?? null, table, error, change, exportTable };
}
