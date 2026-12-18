import { describe, expect, it } from "vitest";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import { addedMessage, deleteQuestion, descendantIds, encodeDraggedPapers, folderChoices, readDraggedPapers } from "./folder-actions";

const folders: readonly LibraryCollectionRecord[] = [
  { id: "thermal", name: "Thermal", paperIds: ["p1"] },
  { id: "striping", name: "Striping", parentId: "thermal", paperIds: ["p2"] },
  { id: "les", name: "LES", parentId: "striping", paperIds: [] },
  { id: "ml", name: "Machine learning", paperIds: ["p1", "p3"] },
];

describe("dragged papers", () => {
  it("round-trips the paper ids", () => {
    expect(readDraggedPapers(encodeDraggedPapers(["p1", "p2"]))).toEqual(["p1", "p2"]);
  });

  it("skips empty lines", () => {
    expect(readDraggedPapers("")).toEqual([]);
    expect(readDraggedPapers("p1\n\n p2 \n")).toEqual(["p1", "p2"]);
  });
});

describe("descendantIds", () => {
  it("finds every folder below one, at any depth", () => {
    expect(descendantIds(folders, "thermal")).toEqual(["striping", "les"]);
    expect(descendantIds(folders, "ml")).toEqual([]);
  });

  it("stops on a loop between folders", () => {
    const loop: readonly LibraryCollectionRecord[] = [
      { id: "a", name: "A", parentId: "b", paperIds: [] },
      { id: "b", name: "B", parentId: "a", paperIds: [] },
    ];
    expect(descendantIds(loop, "a")).toEqual(["b"]);
  });
});

describe("deleteQuestion", () => {
  it("says the papers stay and how many subfolders go with it", () => {
    expect(deleteQuestion(folders, "thermal")).toBe("刪除「Thermal」？裡面 2 個子資料夾也會一起刪掉。論文會留在書庫。");
    expect(deleteQuestion(folders, "ml")).toBe("刪除「Machine learning」？論文會留在書庫。");
  });
});

describe("folderChoices", () => {
  it("lists every folder in tree order and marks the ones that hold the paper", () => {
    expect(folderChoices(folders, "p1")).toEqual([
      { id: "ml", label: "Machine learning", depth: 0, holdsPaper: true },
      { id: "thermal", label: "Thermal", depth: 0, holdsPaper: true },
      { id: "striping", label: "Striping", depth: 1, holdsPaper: false },
      { id: "les", label: "LES", depth: 2, holdsPaper: false },
    ]);
  });
});

describe("addedMessage", () => {
  it("names the folder by its whole path", () => {
    expect(addedMessage(folders, "les", 1)).toBe("已把論文加入「Thermal / Striping / LES」");
    expect(addedMessage(folders, "ml", 3)).toBe("已把 3 篇論文加入「Machine learning」");
  });
});
