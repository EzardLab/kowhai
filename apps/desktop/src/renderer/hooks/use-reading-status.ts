import { useCallback, useEffect, useRef, useState } from "react";
import type { ReadingStatus, ReadingStatusAction } from "../../shared/reading-status-api";
import { autoReadingAction, HandSetLog } from "../library/reading-status";

const handSets = new HandSetLog();

export interface ReadingStatusWriter {
  readonly set: (paperId: string, status: ReadingStatus) => void;
  readonly error: string | null;
}

export function useSetReadingStatus(): ReadingStatusWriter {
  const [error, setError] = useState<string | null>(null);
  const set = useCallback((paperId: string, status: ReadingStatus) => {
    handSets.mark(paperId);
    setError(null);
    window.kowhai.library
      .changeReadingStatus({ kind: "set", paperId, status })
      .then((outcome) => {
        setError(outcome.ok ? null : outcome.message);
      })
      .catch((reason: unknown) => {
        setError(String(reason));
      });
  }, []);
  return { set, error };
}

interface PageCounter {
  readonly current: { readonly handle: { readonly pageCount: () => Promise<number | undefined> } } | null;
}

interface ReadingSession {
  readonly paperId: string;
  readonly openedAt: number;
  markedRead: boolean;
}

function send(action: ReadingStatusAction | undefined): void {
  if (action !== undefined) {
    window.kowhai.library.changeReadingStatus(action).catch(() => undefined);
  }
}

export function useAutoReading(paperId: string, ready: boolean, page: number | null, reader: PageCounter): void {
  const session = useRef<ReadingSession | null>(null);

  useEffect(() => {
    if (!ready) {
      return;
    }
    session.current = { paperId, openedAt: handSets.now(), markedRead: false };
    send(autoReadingAction(paperId, { kind: "opened" }, { setByHand: false, markedRead: false }));
  }, [paperId, ready]);

  useEffect(() => {
    const current = session.current;
    const counter = reader.current;
    if (!ready || page === null || current?.paperId !== paperId || counter === null) {
      return undefined;
    }
    let live = true;
    counter.handle
      .pageCount()
      .then((pageCount) => {
        if (!live || pageCount === undefined) {
          return;
        }
        const action = autoReadingAction(paperId, { kind: "page", page, pageCount }, { setByHand: handSets.setSince(paperId, current.openedAt), markedRead: current.markedRead });
        if (action !== undefined) {
          current.markedRead = true;
          send(action);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [paperId, ready, page, reader]);
}
