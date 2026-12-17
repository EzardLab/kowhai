import { describe, expect, it } from "vitest";
import { locationFor, pageIndexFromViewState } from "./view-state";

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
