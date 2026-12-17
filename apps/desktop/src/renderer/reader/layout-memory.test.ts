import { defaultReaderLayout } from "@kowhai/reader-bridge";
import { describe, expect, it } from "vitest";
import { layoutMemoryIn, layoutMemoryKey } from "./layout-memory";
import type { ViewStorage } from "./view-memory";

function memoryStorage(): ViewStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

describe("layoutMemoryIn", () => {
  it("starts from the default layout and keeps each change after a restart", () => {
    const storage = memoryStorage();
    const first = layoutMemoryIn(storage);
    expect(first.current()).toEqual(defaultReaderLayout);
    first.update({ panelOpen: false });
    expect(first.update({ sidebarOpen: true, sidebarView: "outline" })).toEqual({ ...defaultReaderLayout, panelOpen: false, sidebarOpen: true, sidebarView: "outline" });
    expect(storage.getItem(layoutMemoryKey)).not.toBeNull();
    expect(layoutMemoryIn(storage).current()).toEqual({ ...defaultReaderLayout, panelOpen: false, sidebarOpen: true, sidebarView: "outline" });
  });

  it("keeps the change for this session when the storage refuses to save", () => {
    const memory = layoutMemoryIn({
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
    });
    expect(memory.update({ panelOpen: false }).panelOpen).toBe(false);
    expect(memory.current().panelOpen).toBe(false);
  });
});
