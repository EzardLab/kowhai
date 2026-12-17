import { parseViewState, type ReaderViewState } from "@kowhai/reader-bridge";
import { readStoredJson } from "../boundaries/stored-json";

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

function storedViews(value: unknown): Map<string, ReaderViewState> {
  const views = new Map<string, ReaderViewState>();
  if (!Array.isArray(value)) {
    return views;
  }
  const entries: readonly unknown[] = value;
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      continue;
    }
    const paperId: unknown = entry[0];
    const state = parseViewState(entry[1]);
    if (typeof paperId === "string" && state !== undefined) {
      views.set(paperId, state);
    }
  }
  return views;
}

export function viewMemoryIn(storage: ViewStorage, limit = rememberedPapers): ViewMemory {
  const views = storedViews(readStoredJson(storage.getItem(viewMemoryKey)));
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
