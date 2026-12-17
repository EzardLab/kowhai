import { parseReaderLayout, type ReaderLayout } from "@kowhai/reader-bridge";
import type { ViewStorage } from "./view-memory";

export interface LayoutMemory {
  readonly current: () => ReaderLayout;
  readonly update: (change: Partial<ReaderLayout>) => ReaderLayout;
}

export const layoutMemoryKey = "kowhai.reader.layout";

export function layoutMemoryIn(storage: ViewStorage): LayoutMemory {
  const state = { layout: parseReaderLayout(storage.getItem(layoutMemoryKey)) };
  return {
    current: () => state.layout,
    update: (change) => {
      state.layout = { ...state.layout, ...change };
      try {
        storage.setItem(layoutMemoryKey, JSON.stringify(state.layout));
      } catch {
        return state.layout;
      }
      return state.layout;
    },
  };
}
