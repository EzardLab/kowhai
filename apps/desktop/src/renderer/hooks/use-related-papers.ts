import { useCallback, useSyncExternalStore } from "react";
import { createRelatedStore, type RelatedState } from "../library/related-papers";
import { jobStatus, type JobStatus } from "../tasks/job-status";
import { useActiveJobs } from "./use-active-jobs";

const store = createRelatedStore();

export interface RelatedPapersState extends RelatedState {
  readonly status: (paperId: string) => JobStatus | null;
  readonly find: (paperId: string) => Promise<void>;
  readonly stop: (paperId: string, id: string) => Promise<void>;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useRelatedPapers(): RelatedPapersState {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const { active, stop: stopJob } = useActiveJobs();

  const status = useCallback((paperId: string) => jobStatus(active, (task) => task.kind === "find-papers" && task.paperId === paperId), [active]);

  const find = useCallback(async (paperId: string) => {
    store.begin(paperId);
    try {
      store.finish(paperId, await window.kowhai.findPapers.related(paperId));
    } catch (reason) {
      store.fail(paperId, message(reason));
    }
  }, []);

  const stop = useCallback(
    async (paperId: string, id: string) => {
      try {
        await stopJob(id);
      } catch (reason) {
        store.fail(paperId, message(reason));
      }
    },
    [stopJob],
  );

  return { ...state, status, find, stop };
}
