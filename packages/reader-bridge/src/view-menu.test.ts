import { describe, expect, it } from "vitest";
import { scrollModeFrom, spreadModeFrom, viewMenu, viewModeFromViewState, type ReaderViewControls, type ReaderViewState } from "./view-menu";

const state: ReaderViewState = {
  spread: 0,
  scroll: 0,
  canCopy: false,
  canZoomIn: true,
  canZoomOut: true,
  zoomAuto: false,
  zoomPageWidth: true,
  zoomPageHeight: false,
  split: undefined,
};

function fakeControls(current: ReaderViewState | undefined) {
  const calls: string[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  const controls: ReaderViewControls = {
    state: () => current,
    copy: record("copy"),
    zoomIn: record("zoomIn"),
    zoomOut: record("zoomOut"),
    zoomAuto: record("zoomAuto"),
    zoomPageWidth: record("zoomPageWidth"),
    zoomPageHeight: record("zoomPageHeight"),
    setSpreadMode: (mode) => {
      calls.push(`spread:${String(mode)}`);
    },
    setScrollMode: (mode) => {
      calls.push(`scroll:${String(mode)}`);
    },
    toggleHorizontalSplit: record("horizontalSplit"),
    toggleVerticalSplit: record("verticalSplit"),
    openViewOptions: record("viewOptions"),
  };
  return { controls, calls };
}

const item = (groups: ReturnType<typeof viewMenu>, label: string) => {
  const found = groups.flat().find((each) => each.label === label);
  if (found === undefined) {
    throw new Error(`no menu item ${label}`);
  }
  return found;
};

describe("viewMenu", () => {
  it("offers single and two-page spreads and marks the current one", () => {
    const { controls, calls } = fakeControls(state);
    const groups = viewMenu(controls);
    expect(item(groups, "單頁").checked).toBe(true);
    expect(item(groups, "雙頁").checked).toBe(false);
    item(groups, "雙頁").onCommand();
    item(groups, "雙頁（第一頁單獨）").onCommand();
    expect(calls).toEqual(["spread:1", "spread:2"]);
  });

  it("turns spreads off while scrolling sideways, because the PDF viewer ignores them there", () => {
    const groups = viewMenu(fakeControls({ ...state, scroll: 1 }).controls);
    expect(item(groups, "雙頁").disabled).toBe(true);
    expect(item(groups, "水平捲動").checked).toBe(true);
  });

  it("shows copy only when text is selected", () => {
    expect(viewMenu(fakeControls(state).controls).flat().some((each) => each.label === "複製")).toBe(false);
    const { controls, calls } = fakeControls({ ...state, canCopy: true });
    const groups = viewMenu(controls);
    expect(groups[0]?.map((each) => each.label)).toEqual(["複製"]);
    item(groups, "複製").onCommand();
    expect(calls).toEqual(["copy"]);
  });

  it("follows what the reader allows for zoom and split view", () => {
    const { controls, calls } = fakeControls({ ...state, canZoomIn: false, split: "vertical" });
    const groups = viewMenu(controls);
    expect(item(groups, "放大").disabled).toBe(true);
    expect(item(groups, "符合頁寬").checked).toBe(true);
    expect(item(groups, "左右分割畫面").checked).toBe(true);
    item(groups, "上下分割畫面").onCommand();
    item(groups, "平鋪捲動").onCommand();
    item(groups, "更多檢視選項…").onCommand();
    expect(calls).toEqual(["horizontalSplit", "scroll:2", "viewOptions"]);
  });

  it("offers only the view options while the PDF is still loading", () => {
    const groups = viewMenu(fakeControls(undefined).controls);
    expect(groups.flat().map((each) => each.label)).toEqual(["更多檢視選項…"]);
  });
});

describe("view mode parsing", () => {
  it("reads the spread and scroll modes zotero/reader reports for a PDF view", () => {
    expect(viewModeFromViewState({ pageIndex: 0, scale: "page-width", scrollMode: 2, spreadMode: 1 })).toEqual({ spread: 1, scroll: 2 });
  });

  it("ignores a view state without both modes or with unknown ones", () => {
    expect(viewModeFromViewState(null)).toBeUndefined();
    expect(viewModeFromViewState({ pageIndex: 0 })).toBeUndefined();
    expect(viewModeFromViewState({ scrollMode: 3, spreadMode: 0 })).toBeUndefined();
    expect(spreadModeFrom("1")).toBeUndefined();
    expect(scrollModeFrom(1.5)).toBeUndefined();
  });
});
