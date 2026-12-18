import { describe, expect, it } from "vitest";
import type { LibraryPaper } from "../library/papers";
import { shelfPapers, shelfSize } from "./reader-shelf";

function paper(index: number): LibraryPaper {
  return { id: `paper-${index}`, title: `Paper ${index}`, authors: "作者不明", hasPdf: true, tags: [], personCount: 0, agentCount: 0, pendingCount: 0 };
}

describe("shelfPapers", () => {
  it("offers nothing for an empty library", () => {
    expect(shelfPapers([])).toEqual({ shown: [], more: 0 });
  });

  it("lists the newest papers first", () => {
    const shelf = shelfPapers([paper(1), paper(2), paper(3)]);
    expect(shelf.shown.map((each) => each.id)).toEqual(["paper-3", "paper-2", "paper-1"]);
    expect(shelf.more).toBe(0);
  });

  it(`shows at most ${shelfSize} papers and counts the rest`, () => {
    const papers = Array.from({ length: shelfSize + 3 }, (_, index) => paper(index + 1));
    const shelf = shelfPapers(papers);
    expect(shelf.shown).toHaveLength(shelfSize);
    expect(shelf.shown[0]?.id).toBe(`paper-${shelfSize + 3}`);
    expect(shelf.more).toBe(3);
  });
});
