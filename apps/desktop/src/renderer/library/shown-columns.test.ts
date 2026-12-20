import { describe, expect, it } from "vitest";
import { formatHiddenColumns, parseHiddenColumns, toggleColumn } from "./shown-columns";

describe("hidden library columns", () => {
  it("come back as they were saved", () => {
    expect(parseHiddenColumns(formatHiddenColumns(new Set(["venue", "pdf"])))).toEqual(new Set(["pdf", "venue"]));
    expect(parseHiddenColumns(formatHiddenColumns(new Set()))).toEqual(new Set());
  });

  it("ignore anything that is not a column that can be hidden", () => {
    expect(parseHiddenColumns(null)).toEqual(new Set());
    expect(parseHiddenColumns("title,year,,marks,year")).toEqual(new Set(["year"]));
  });

  it("hide a shown column and show a hidden one", () => {
    expect(toggleColumn(new Set(), "author")).toEqual(new Set(["author"]));
    expect(toggleColumn(new Set(["author", "year"]), "author")).toEqual(new Set(["year"]));
  });
});
