import { useCallback, useEffect, useState } from "react";
import type { SyncStatus } from "../../shared/bridge";

export interface LibraryNote {
  readonly note: string | null;
  readonly status: SyncStatus | null;
  readonly error: string | null;
  readonly setNote: (note: string) => void;
  readonly syncNow: () => void;
  readonly refreshStatus: () => void;
}

export function useLibraryNote(): LibraryNote {
  const [note, setLocalNote] = useState<string | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const library = window.kowhai.library;
    let active = true;
    const unsubscribe = library.onNoteChanged((next) => {
      setLocalNote(next);
    });
    const stopSync = window.kowhai.sync.onChanged((overview) => {
      setStatus(overview.status);
    });
    Promise.all([library.getNote(), library.getSyncStatus()])
      .then(([loadedNote, loadedStatus]) => {
        if (active) {
          setLocalNote(loadedNote);
          setStatus(loadedStatus);
        }
      })
      .catch((reason: unknown) => {
        setError(String(reason));
      });
    return () => {
      active = false;
      unsubscribe();
      stopSync();
    };
  }, []);

  const setNote = useCallback((next: string) => {
    setLocalNote(next);
    window.kowhai.library.setNote(next).catch((reason: unknown) => {
      setError(String(reason));
    });
  }, []);

  const syncNow = useCallback(() => {
    setStatus((current) => (current === null ? current : { ...current, state: "syncing", message: "" }));
    window.kowhai.library
      .syncNow()
      .then(setStatus)
      .catch((reason: unknown) => {
        setError(String(reason));
      });
  }, []);

  const refreshStatus = useCallback(() => {
    window.kowhai.library
      .getSyncStatus()
      .then(setStatus)
      .catch((reason: unknown) => {
        setError(String(reason));
      });
  }, []);

  return { note, status, error, setNote, syncNow, refreshStatus };
}
