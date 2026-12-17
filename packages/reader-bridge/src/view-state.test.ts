import { describe, expect, it } from "vitest";
import { locationFor, pageIndexFromViewState, parseRememberedViews, parseViewState, viewStateHandler, type ReaderViewState } from "./view-state";

describe("pageIndexFromViewState", () => {
  it("reads the page index zotero/reader reports for a PDF view", () => {
    expect(pageIndexFromViewState({ pageIndex: 2, scale: "page-width", top: 10, left: 0 })).toBe(2);
    expect(pageIndexFromViewState({ pageIndex: 0 })).toBe(0);
  });

  it("ignores a missing view, a missing page and a page that is not a whole non-negative number", () => {
    expect(pageIndexFromViewState(null)).toBeUndefined();
    expect(pageIndexFromViewState(undefined)).toBeUndefined();
    expect(pageIndexFromViewState({ scale: 1 })).toBeUndefined();
    expect(pageIndexFromViewState({ pageIndex: "2" })).toBeUndefined();
    expect(pageIndexFromViewState({ pageIndex: -1 })).toBeUndefined();
    expect(pageIndexFromViewState({ pageIndex: 1.5 })).toBeUndefined();
  });
});

describe("locationFor", () => {
  it("goes to the highlight when the reader knows it, and to its page when not", () => {
    expect(locationFor("reader-a", 4)).toEqual({ annotationID: "reader-a" });
    expect(locationFor(undefined, 4)).toEqual({ pageIndex: 4 });
  });
});

describe("parseViewState", () => {
  it("keeps the page, zoom, scroll position and page layout zotero/reader reports", () => {
    expect(parseViewState({ pageIndex: 4, scale: 160, top: 792, left: 0, scrollMode: 0, spreadMode: 1 })).toEqual({
      pageIndex: 4,
      scale: 160,
      top: 792,
      left: 0,
      scrollMode: 0,
      spreadMode: 1,
    });
    expect(parseViewState({ pageIndex: 0, scale: "page-width" })).toEqual({ pageIndex: 0, scale: "page-width" });
  });

  it("drops fields it does not know, such as read-aloud and reading-mode state", () => {
    expect(parseViewState({ pageIndex: 2, lastReadAloudPosition: { x: 1 }, sdtViewState: {} })).toEqual({ pageIndex: 2 });
  });

  it("refuses a view without a usable page or with a broken zoom", () => {
    expect(parseViewState(null)).toBeUndefined();
    expect(parseViewState({ scale: 100 })).toBeUndefined();
    expect(parseViewState({ pageIndex: -1 })).toBeUndefined();
    expect(parseViewState({ pageIndex: 1, scale: 0 })).toBeUndefined();
    expect(parseViewState({ pageIndex: 1, scale: "huge" })).toBeUndefined();
    expect(parseViewState({ pageIndex: 1, top: Number.NaN })).toBeUndefined();
  });
});

describe("viewStateHandler", () => {
  it("reports the page and the whole view of the main pane", () => {
    const pages: number[] = [];
    const views: ReaderViewState[] = [];
    const handle = viewStateHandler({ onPageChange: (page) => pages.push(page), onViewStateChange: (view) => views.push(view) });
    handle({ pageIndex: 3, scale: 120 }, true);
    handle({ pageIndex: 5, scale: 120 }, undefined);
    expect(pages).toEqual([3, 5]);
    expect(views).toEqual([
      { pageIndex: 3, scale: 120 },
      { pageIndex: 5, scale: 120 },
    ]);
  });

  it("ignores the second pane of a split view and views it cannot read", () => {
    const pages: number[] = [];
    const views: ReaderViewState[] = [];
    const handle = viewStateHandler({ onPageChange: (page) => pages.push(page), onViewStateChange: (view) => views.push(view) });
    handle({ pageIndex: 3, scale: 120 }, false);
    handle({ pageIndex: 2, scale: "huge" }, true);
    expect(pages).toEqual([2]);
    expect(views).toEqual([]);
  });
});

describe("parseRememberedViews", () => {
  it("reads saved [paper id, view] pairs and skips the ones it cannot read", () => {
    const text = JSON.stringify([["paper-a", { pageIndex: -1 }], ["paper-b", { pageIndex: 2, scale: 90 }], ["paper-c"], 5]);
    expect(parseRememberedViews(text)).toEqual([["paper-b", { pageIndex: 2, scale: 90 }]]);
  });

  it("gives nothing back for text that is not a saved list", () => {
    expect(parseRememberedViews("{not json")).toEqual([]);
    expect(parseRememberedViews(JSON.stringify({ "paper-a": { pageIndex: 1 } }))).toEqual([]);
  });
});
