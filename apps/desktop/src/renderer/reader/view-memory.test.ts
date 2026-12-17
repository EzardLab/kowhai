import { describe, expect, it } from "vitest";
import { viewMemoryIn, viewMemoryKey, type ViewStorage } from "./view-memory";

function memoryStorage(initial?: string): ViewStorage & { readonly items: Map<string, string> } {
  const items = new Map<string, string>(initial === undefined ? [] : [[viewMemoryKey, initial]]);
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

describe("viewMemoryIn", () => {
  it("remembers where each paper was left and gives it back after a restart", () => {
    const storage = memoryStorage();
    const first = viewMemoryIn(storage);
    first.remember("paper-a", { pageIndex: 4, scale: 150, top: 300, left: 0, scrollMode: 0, spreadMode: 1 });
    first.remember("paper-b", { pageIndex: 1, scale: "page-width" });
    const restarted = viewMemoryIn(storage);
    expect(restarted.recall("paper-a")).toEqual({ pageIndex: 4, scale: 150, top: 300, left: 0, scrollMode: 0, spreadMode: 1 });
    expect(restarted.recall("paper-b")).toEqual({ pageIndex: 1, scale: "page-width" });
    expect(restarted.recall("paper-c")).toBeUndefined();
  });

  it("keeps the latest view of a paper", () => {
    const memory = viewMemoryIn(memoryStorage());
    memory.remember("paper-a", { pageIndex: 1 });
    memory.remember("paper-a", { pageIndex: 7, scale: 90 });
    expect(memory.recall("paper-a")).toEqual({ pageIndex: 7, scale: 90 });
  });

  it("forgets the papers read longest ago once it holds more than its limit", () => {
    const storage = memoryStorage();
    const memory = viewMemoryIn(storage, 2);
    memory.remember("paper-a", { pageIndex: 1 });
    memory.remember("paper-b", { pageIndex: 2 });
    memory.remember("paper-a", { pageIndex: 3 });
    memory.remember("paper-c", { pageIndex: 4 });
    const restarted = viewMemoryIn(storage, 2);
    expect(restarted.recall("paper-b")).toBeUndefined();
    expect(restarted.recall("paper-a")).toEqual({ pageIndex: 3 });
    expect(restarted.recall("paper-c")).toEqual({ pageIndex: 4 });
  });

  it("starts empty when what was saved is broken, and skips entries it cannot read", () => {
    expect(viewMemoryIn(memoryStorage("{not json")).recall("paper-a")).toBeUndefined();
    expect(viewMemoryIn(memoryStorage(JSON.stringify({ "paper-a": { pageIndex: 1 } }))).recall("paper-a")).toBeUndefined();
    const mixed = viewMemoryIn(memoryStorage(JSON.stringify([["paper-a", { pageIndex: -1 }], ["paper-b", { pageIndex: 2 }], ["paper-c"], 5])));
    expect(mixed.recall("paper-a")).toBeUndefined();
    expect(mixed.recall("paper-b")).toEqual({ pageIndex: 2 });
  });

  it("keeps reading when the storage refuses to save", () => {
    const memory = viewMemoryIn({
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
    });
    memory.remember("paper-a", { pageIndex: 3 });
    expect(memory.recall("paper-a")).toEqual({ pageIndex: 3 });
  });
});
