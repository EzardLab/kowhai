import { useEffect, useState } from "react";
import type { LibraryPapersSnapshot } from "../../shared/bridge";
import { libraryPapers } from "../library/from-core";
import type { LibraryPaper } from "../library/papers";

const partsShownInRows: readonly string[] = ["papers", "annotations", "claims"];

export interface LibraryPapers {
  readonly papers: readonly LibraryPaper[];
  readonly error: string | null;
}

const noPapers: readonly LibraryPaper[] = [];

export function useLibraryPapers(): LibraryPapers {
  const [papers, setPapers] = useState<readonly LibraryPaper[]>(noPapers);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const library = window.kowhai.library;
    let active = true;
    let loads = 0;
    const load = (): void => {
      loads += 1;
      const thisLoad = loads;
      library
        .listPapers()
        .then((snapshot: LibraryPapersSnapshot) => {
          if (active && thisLoad === loads) {
            setPapers(libraryPapers(snapshot));
            setError(null);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(String(reason));
          }
        });
    };
    const unsubscribe = library.onChanged((change) => {
      if (change.parts.some((part) => partsShownInRows.includes(part))) {
        load();
      }
    });
    load();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { papers, error };
}
