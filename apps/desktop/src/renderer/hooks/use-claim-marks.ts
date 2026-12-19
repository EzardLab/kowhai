import type { AnnotatedReader } from "@kowhai/reader-bridge";
import { useEffect, useState, type RefObject } from "react";
import { claimMarks, type ShownClaim } from "../reader/reader-claims";

const none: ReadonlySet<string> = new Set();

export function useClaimMarks(reader: RefObject<AnnotatedReader | null>, ready: boolean, claims: readonly ShownClaim[]): ReadonlySet<string> {
  const [missing, setMissing] = useState(none);

  useEffect(() => {
    const current = reader.current;
    if (!ready || current === null) {
      return undefined;
    }
    let active = true;
    void current.showClaims(claimMarks(claims)).then((found) => {
      if (active && found !== undefined) {
        setMissing(found);
      }
    });
    return () => {
      active = false;
    };
  }, [reader, ready, claims]);

  return missing;
}
