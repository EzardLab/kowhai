import { listClaims } from "@kowhai/core";
import { useEffect, useEffectEvent, useState } from "react";
import { RendererMirror } from "../notes/mirror";
import { shownClaims, type ShownClaim } from "../reader/reader-claims";

interface PaperClaims {
  readonly paperId: string;
  readonly claims: readonly ShownClaim[];
}

const none: readonly ShownClaim[] = [];

export function usePaperClaims(paperId: string, onError: (reason: unknown) => void): readonly ShownClaim[] {
  const [loaded, setLoaded] = useState<PaperClaims | null>(null);
  const failed = useEffectEvent(onError);

  useEffect(() => {
    let active = true;
    const mirror = new RendererMirror(window.kowhai.libraryDoc, () => undefined);
    const unsubscribe = mirror.onChange(() => {
      setLoaded({ paperId, claims: shownClaims(listClaims(mirror.library, { paperId })) });
    });
    mirror.start().catch((reason: unknown) => {
      if (active) {
        failed(reason);
      }
    });
    return () => {
      active = false;
      unsubscribe();
      mirror.dispose();
    };
  }, [paperId]);

  return loaded !== null && loaded.paperId === paperId ? loaded.claims : none;
}
