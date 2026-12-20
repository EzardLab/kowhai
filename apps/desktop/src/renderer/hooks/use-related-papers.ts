import { useCallback, useSyncExternalStore } from "react";
import { createRelatedStore, type RelatedState } from "../library/related-papers";

const store = createRelatedStore();

export interface RelatedPapersState extends RelatedState {
  readonly find: (paperId: string) => Promise<void>;
  readonly cancel: () => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useRelatedPapers(): RelatedPapersState {
  const state = useSyncExternalStore(store.subscribe, store.get);

  const find = useCallback(async (paperId: string) => {
    store.begin(paperId);
    try {
      store.finish(paperId, await window.kowhai.findPapers.related(paperId));
    } catch (reason) {
      store.fail(paperId, message(reason));
    }
  }, []);

  const cancel = useCallback(async () => {
    const paperId = store.get().running;
    try {
      await window.kowhai.findPapers.cancel();
    } catch (reason) {
      if (paperId !== null) {
        store.fail(paperId, message(reason));
      }
    }
  }, []);

  return { ...state, find, cancel };
}
