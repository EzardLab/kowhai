import { useEffect, useState } from "react";
import type { PaperDetailsBridge, PaperDetailsView } from "../../shared/paper-details-api";

export interface PaperDetailsState {
  readonly view: PaperDetailsView | null;
  readonly error: string | null;
  readonly missing: boolean;
}

const loading: PaperDetailsState = { view: null, error: null, missing: false };

export function usePaperDetails(source: PaperDetailsBridge, paperId: string, revision: unknown): PaperDetailsState {
  const [state, setState] = useState<PaperDetailsState>(loading);

  useEffect(() => {
    let active = true;
    source.paperDetails(paperId).then(
      (view) => {
        if (active) {
          setState({ view, error: null, missing: view === null });
        }
      },
      (reason: unknown) => {
        if (active) {
          setState({ view: null, error: String(reason), missing: false });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [source, paperId, revision]);

  return state;
}
