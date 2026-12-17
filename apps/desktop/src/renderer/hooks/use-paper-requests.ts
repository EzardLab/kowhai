import { useEffect, useRef, useSyncExternalStore } from "react";
import type { PendingStore } from "../reader/pending-store";
import type { JumpStore, ReaderJump } from "../reader/reader-jump";
import type { PaperOpenRequest } from "../reader/reader-open";

export function usePaperRequests(
  opens: PendingStore<PaperOpenRequest>,
  jumps: JumpStore,
  openPaperId: string | undefined,
  open: (paperId: string) => void,
): void {
  const opening = useSyncExternalStore(opens.subscribe, opens.pending);
  const jump = useSyncExternalStore(jumps.subscribe, jumps.pending);
  const tried = useRef<ReaderJump | null>(null);
  useEffect(() => {
    if (opening !== null) {
      opens.settle(opening);
      if (jump !== null && jump.paperId !== opening.paperId) {
        jumps.drop();
      }
      if (opening.paperId !== openPaperId) {
        open(opening.paperId);
      }
      return;
    }
    if (jump !== null && jump.paperId !== openPaperId && tried.current !== jump) {
      tried.current = jump;
      open(jump.paperId);
    }
  });
}
