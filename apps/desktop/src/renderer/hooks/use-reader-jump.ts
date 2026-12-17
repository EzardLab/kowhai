import { useEffect, useSyncExternalStore } from "react";
import type { JumpStore, ReaderJump } from "../reader/reader-jump";

export function useReaderJump(store: JumpStore, tryJump: (jump: ReaderJump) => boolean): ReaderJump | null {
  const jump = useSyncExternalStore(store.subscribe, store.pending);
  useEffect(() => {
    if (jump !== null && tryJump(jump)) {
      store.settle(jump);
    }
  });
  return jump;
}
