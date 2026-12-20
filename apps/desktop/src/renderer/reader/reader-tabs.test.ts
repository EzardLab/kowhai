import { describe, expect, it } from "vitest";
import { activeTab, closeTab, formatTabs, loadedLimit, noReaderTabs, openTab, parseTabs, selectTab, tabBeside, unloadAllBut, type OpenedPaper, type ReaderTabs } from "./reader-tabs";

function paper(id: string): OpenedPaper {
  return { name: `${id}.pdf`, bytes: new Uint8Array([1]), paper: { paperId: id, title: id, annotations: [], viewerId: "me", members: [] } };
}

function opened(...ids: readonly string[]): ReaderTabs {
  return ids.reduce((tabs, id) => openTab(tabs, paper(id)), noReaderTabs);
}

const ids = (state: ReaderTabs) => state.tabs.map((tab) => tab.paperId);
const loaded = (state: ReaderTabs) => state.tabs.filter((tab) => tab.pdf !== null).map((tab) => tab.paperId);

describe("reader tabs", () => {
  it("opens each paper in its own tab and shows the newest", () => {
    const state = opened("a", "b");
    expect(ids(state)).toEqual(["a", "b"]);
    expect(state.activeId).toBe("b");
  });

  it("goes to the open tab instead of opening a paper twice, with its annotations read again", () => {
    const before = opened("a", "b");
    const state = openTab(before, paper("a"));
    expect(ids(state)).toEqual(["a", "b"]);
    expect(state.activeId).toBe("a");
    expect(activeTab(state)?.pdf?.load).not.toBe(before.tabs[0]?.pdf?.load);
  });

  it("lets go of every loaded paper but the shown one, so the others read their marks again when shown", () => {
    const state = unloadAllBut(opened("a", "b", "c"), "c");
    expect(ids(state)).toEqual(["a", "b", "c"]);
    expect(loaded(state)).toEqual(["c"]);
    expect(state.activeId).toBe("c");
    expect(loaded(unloadAllBut(opened("a", "b"), null))).toEqual([]);
  });

  it("keeps the most recently used papers loaded and every tab in place", () => {
    const state = openTab(selectTab(opened("a", "b", "c"), "a"), paper("d"));
    expect(loadedLimit).toBe(3);
    expect(ids(state)).toEqual(["a", "b", "c", "d"]);
    expect(loaded(state)).toEqual(["a", "c", "d"]);
  });

  it("loads an unloaded tab again in its old place", () => {
    const unloaded = selectTab(opened("a", "b", "c", "d"), "a");
    expect(activeTab(unloaded)?.pdf).toBeNull();
    const state = openTab(unloaded, paper("a"));
    expect(ids(state)).toEqual(["a", "b", "c", "d"]);
    expect(loaded(state)).toEqual(["a", "c", "d"]);
  });

  it("gives a paper that was loaded again a new load number", () => {
    const first = opened("a").tabs[0]?.pdf?.load;
    const again = openTab(selectTab(opened("a", "b", "c", "d"), "a"), paper("a"));
    expect(activeTab(again)?.pdf?.load).not.toBe(first);
  });

  it("shows the neighbour when the open tab closes", () => {
    expect(closeTab(selectTab(opened("a", "b", "c"), "b"), "b").activeId).toBe("c");
    expect(closeTab(opened("a", "b", "c"), "c").activeId).toBe("b");
    expect(closeTab(opened("a"), "a").activeId).toBeNull();
  });

  it("stays on the open tab when another one closes", () => {
    const state = closeTab(opened("a", "b"), "a");
    expect(ids(state)).toEqual(["b"]);
    expect(state.activeId).toBe("b");
  });

  it("brings the tabs back unloaded after a restart, also with odd names", () => {
    const state = openTab(opened("a"), { ...paper("b"), name: "熱傳 & flow=1.pdf" });
    const restored = parseTabs(formatTabs(state));
    expect(restored.tabs.map((tab) => [tab.paperId, tab.name])).toEqual([["a", "a.pdf"], ["b", "熱傳 & flow=1.pdf"]]);
    expect(restored.activeId).toBeNull();
    expect(loaded(restored)).toEqual([]);
  });

  it("starts without tabs when nothing usable was saved", () => {
    expect(parseTabs(null)).toEqual(noReaderTabs);
    expect(parseTabs("paper=a")).toEqual(noReaderTabs);
  });

  it("steps through the library and the papers in a ring", () => {
    const state = opened("a", "b");
    expect([null, "a", "b"].map((id) => tabBeside(state, id, 1))).toEqual(["a", "b", null]);
    expect([null, "a", "b"].map((id) => tabBeside(state, id, -1))).toEqual(["b", null, "a"]);
    expect(tabBeside(noReaderTabs, null, 1)).toBeNull();
  });

  it("ignores a tab that is not open", () => {
    const state = opened("a");
    expect(selectTab(state, "x")).toBe(state);
    expect(closeTab(state, "x")).toBe(state);
  });
});
