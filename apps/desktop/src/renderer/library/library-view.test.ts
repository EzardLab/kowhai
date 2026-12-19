import { describe, expect, it } from "vitest";
import { freshView, viewOf } from "./library-view";

describe("viewOf", () => {
  const view = { ...freshView({ kind: "all" }), query: "twin", selectedId: "p1" };

  it("keeps the search and the open paper in the same folder", () => {
    expect(viewOf(view, { kind: "all" })).toBe(view);
  });

  it("starts empty in another folder", () => {
    expect(viewOf(view, { kind: "unfiled" })).toEqual({ folder: "unfiled", query: "", selectedId: null });
    expect(viewOf(view, { kind: "collection", id: "c1" })).toEqual({ folder: "c1", query: "", selectedId: null });
  });
});
