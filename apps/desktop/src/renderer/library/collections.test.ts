import { describe, expect, it } from "vitest";
import { collectionPath, collectionTree, visibleCollections, type CollectionNode } from "./collections";

const names = (nodes: readonly CollectionNode[]): unknown[] =>
  nodes.map((node) => (node.children.length === 0 ? node.name : [node.name, names(node.children)]));

describe("collectionTree", () => {
  it("nests folders under their parents and sorts each level by name", () => {
    const tree = collectionTree([
      { id: "c3", name: "Machine learning", paperIds: ["p1"] },
      { id: "c2", name: "Thermal striping", parentId: "c1", paperIds: ["p2"] },
      { id: "c1", name: "Thermal hydraulics", paperIds: [] },
      { id: "c4", name: "Chapter 10", parentId: "c1", paperIds: [] },
      { id: "c5", name: "Chapter 9", parentId: "c1", paperIds: [] },
    ]);
    expect(names(tree)).toEqual(["Machine learning", ["Thermal hydraulics", ["Chapter 9", "Chapter 10", "Thermal striping"]]]);
    expect(tree[1]?.children[2]).toMatchObject({ id: "c2", depth: 1, paperIds: ["p2"] });
  });

  it("shows a folder whose parent is missing, or that loops back to itself, at the top", () => {
    const tree = collectionTree([
      { id: "a", name: "A", parentId: "b", paperIds: [] },
      { id: "b", name: "B", parentId: "a", paperIds: [] },
      { id: "c", name: "C", parentId: "gone", paperIds: [] },
      { id: "d", name: "D", parentId: "d", paperIds: [] },
    ]);
    expect(names(tree)).toEqual([["A", ["B"]], "C", "D"]);
  });

  it("lists only the folders whose parents are open", () => {
    const tree = collectionTree([
      { id: "c1", name: "Thermal hydraulics", paperIds: [] },
      { id: "c2", name: "Thermal striping", parentId: "c1", paperIds: [] },
      { id: "c3", name: "Sodium", parentId: "c2", paperIds: [] },
    ]);
    expect(visibleCollections(tree, new Set()).map((node) => node.id)).toEqual(["c1"]);
    expect(visibleCollections(tree, new Set(["c1"])).map((node) => node.id)).toEqual(["c1", "c2"]);
    expect(visibleCollections(tree, new Set(["c1", "c2"])).map((node) => [node.id, node.depth])).toEqual([["c1", 0], ["c2", 1], ["c3", 2]]);
  });
});

describe("collectionPath", () => {
  it("names a folder with its parents and stops at a loop", () => {
    const collections = [
      { id: "c1", name: "Thermal hydraulics", paperIds: [] },
      { id: "c2", name: "Thermal striping", parentId: "c1", paperIds: [] },
      { id: "a", name: "A", parentId: "b", paperIds: [] },
      { id: "b", name: "B", parentId: "a", paperIds: [] },
    ];
    expect(collectionPath(collections, "c2")).toEqual(["Thermal hydraulics", "Thermal striping"]);
    expect(collectionPath(collections, "a")).toEqual(["B", "A"]);
    expect(collectionPath(collections, "gone")).toEqual([]);
  });
});
