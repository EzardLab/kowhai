import { listSummaries } from "@kowhai/core";
import { useEffect, useState } from "react";
import { RendererMirror } from "../notes/mirror";
import type { CardSummary } from "../summary/summary-card";

interface Loaded {
  readonly paperId: string;
  readonly summaries: readonly CardSummary[];
}

const none: readonly CardSummary[] = [];

export function usePaperSummaries(paperId: string): readonly CardSummary[] {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    const mirror = new RendererMirror(window.kowhai.libraryDoc, () => undefined);
    const unsubscribe = mirror.onChange(() => {
      setLoaded({ paperId, summaries: listSummaries(mirror.library, { paperId }) });
    });
    mirror.start().catch(() => undefined);
    return () => {
      unsubscribe();
      mirror.dispose();
    };
  }, [paperId]);

  return loaded !== null && loaded.paperId === paperId ? loaded.summaries : none;
}
