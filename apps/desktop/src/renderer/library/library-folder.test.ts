import { describe, expect, it } from "vitest";
import { folderTitle, papersInFolder, unfiledCount } from "./library-folder";

const collections = [
  { id: "c1", name: "熱流", paperIds: ["p1", "p2"] },
  { id: "c2", name: "鉛鉍", parentId: "c1", paperIds: ["p2"] },
];
const papers = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];

describe("papersInFolder", () => {
  it("shows every paper for all papers, the papers held by a folder, and papers in no folder for 未分類", () => {
    expect(papersInFolder(papers, collections, { kind: "all" }).map((paper) => paper.id)).toEqual(["p1", "p2", "p3"]);
    expect(papersInFolder(papers, collections, { kind: "collection", id: "c2" }).map((paper) => paper.id)).toEqual(["p2"]);
    expect(papersInFolder(papers, collections, { kind: "unfiled" }).map((paper) => paper.id)).toEqual(["p3"]);
  });

  it("falls back to every paper when the folder was deleted on another computer", () => {
    expect(papersInFolder(papers, collections, { kind: "collection", id: "gone" })).toHaveLength(3);
  });
});

describe("folderTitle", () => {
  it("names all papers, 未分類 and a folder by its path", () => {
    expect(folderTitle(collections, { kind: "all" })).toBe("全部論文");
    expect(folderTitle(collections, { kind: "unfiled" })).toBe("未分類");
    expect(folderTitle(collections, { kind: "collection", id: "c2" })).toBe("熱流 / 鉛鉍");
    expect(folderTitle(collections, { kind: "collection", id: "gone" })).toBe("全部論文");
  });
});

describe("unfiledCount", () => {
  it("counts the papers that no folder holds", () => {
    expect(unfiledCount(papers, collections)).toBe(1);
  });
});
