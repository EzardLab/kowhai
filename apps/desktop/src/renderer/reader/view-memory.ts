import { parseRememberedViews, type ReaderViewState } from "@kowhai/reader-bridge";

export interface ViewStorage {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
}

export interface ViewMemory {
  readonly recall: (paperId: string) => ReaderViewState | undefined;
  readonly remember: (paperId: string, state: ReaderViewState) => void;
}

export const viewMemoryKey = "kowhai.reader.views";
export const rememberedPapers = 200;

export function viewMemoryIn(storage: ViewStorage, limit = rememberedPapers): ViewMemory {
  const saved = storage.getItem(viewMemoryKey);
  const views = new Map<string, ReaderViewState>(saved === null ? [] : parseRememberedViews(saved));
  return {
    recall: (paperId) => views.get(paperId),
    remember: (paperId, state) => {
      views.delete(paperId);
      views.set(paperId, state);
      while (views.size > limit) {
        const oldest = views.keys().next();
        if (oldest.done === true) {
          break;
        }
        views.delete(oldest.value);
      }
      try {
        storage.setItem(viewMemoryKey, JSON.stringify([...views]));
      } catch {
        return;
      }
    },
  };
}
