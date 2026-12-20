import { describe, expect, it } from "vitest";
import { askAboutSelectionLabel, selectionFromRanges, withAskItem } from "./selection";
import type { ContextMenuGroups } from "./view-menu";

const range = (pageIndex: number, text: string) => ({ anchorOffset: 0, headOffset: text.length, rects: [[1, 2, 3, 4]], text, position: { pageIndex, rects: [[1, 2, 3, 4]] }, sortIndex: "00000|000001|00010" });

describe("selectionFromRanges", () => {
  it("reads the selected words and their page", () => {
    expect(selectionFromRanges([range(2, "People and agents read")])).toEqual({ text: "People and agents read", page: 2 });
  });

  it("joins a selection over two pages in page order, as zotero/reader does", () => {
    expect(selectionFromRanges([range(4, "papers together."), range(3, "People and agents read")])).toEqual({
      text: "People and agents read papers together.",
      page: 3,
    });
  });

  it("finds nothing when there is no selection, a collapsed one, or one without words", () => {
    expect(selectionFromRanges(undefined)).toBeUndefined();
    expect(selectionFromRanges([])).toBeUndefined();
    expect(selectionFromRanges([{ collapsed: true, anchorOffset: 3, headOffset: 3, rects: [], text: "" }])).toBeUndefined();
    expect(selectionFromRanges([range(0, "  \n ")])).toBeUndefined();
    expect(selectionFromRanges([{ text: "x", position: { pageIndex: "1" } }])).toBeUndefined();
    expect(selectionFromRanges([{ text: "x", pageIndex: 1 }])).toBeUndefined();
  });
});

describe("withAskItem", () => {
  const view: ContextMenuGroups = [[{ label: "複製", onCommand: () => undefined }], [{ label: "放大", onCommand: () => undefined }]];

  it("puts 問 Claude first while words are selected and hands them over", () => {
    const asked: unknown[] = [];
    const groups = withAskItem(view, { text: "People", page: 0 }, (selection) => asked.push(selection));
    expect(groups.map((group) => group.map((item) => item.label))).toEqual([[askAboutSelectionLabel], ["複製"], ["放大"]]);
    groups[0]?.[0]?.onCommand();
    expect(asked).toEqual([{ text: "People", page: 0 }]);
  });

  it("leaves the menu alone with no selection or no one to ask", () => {
    expect(withAskItem(view, undefined, () => undefined)).toBe(view);
    expect(withAskItem(view, { text: "People", page: 0 }, undefined)).toBe(view);
  });
});
