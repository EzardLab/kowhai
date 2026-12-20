import { useCallback, useEffect, useState } from "react";
import type { ExportOutcome, RestoreOutcome, VersionSummary } from "../../shared/versions";

export type VersionsBusy = "saving" | "restoring" | "exporting" | null;

export interface Versions {
  readonly versions: readonly VersionSummary[] | null;
  readonly busy: VersionsBusy;
  readonly error: string | null;
  readonly save: (label: string) => Promise<void>;
  readonly restore: (id: string) => Promise<RestoreOutcome | null>;
  readonly exportFolder: () => Promise<ExportOutcome | null>;
}

export function useVersions(): Versions {
  const [versions, setVersions] = useState<readonly VersionSummary[] | null>(null);
  const [busy, setBusy] = useState<VersionsBusy>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      window.kowhai.versions
        .list()
        .then((loaded) => {
          if (active) {
            setVersions(loaded);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(String(reason));
          }
        });
    };
    load();
    const stop = window.kowhai.versions.onChanged(load);
    return () => {
      active = false;
      stop();
    };
  }, []);

  const run = useCallback(async <T,>(kind: Exclude<VersionsBusy, null>, action: () => Promise<T>): Promise<T | null> => {
    setBusy(kind);
    setError(null);
    try {
      const result = await action();
      setVersions(await window.kowhai.versions.list());
      return result;
    } catch (reason) {
      setError(String(reason));
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  const save = useCallback(async (label: string) => {
    await run("saving", () => window.kowhai.versions.save(label));
  }, [run]);
  const restore = useCallback((id: string) => run("restoring", () => window.kowhai.versions.restore(id)), [run]);
  const exportFolder = useCallback(() => run("exporting", () => window.kowhai.versions.exportFolder()), [run]);

  return { versions, busy, error, save, restore, exportFolder };
}
