import { describe, expect, it } from "vitest";
import { matchPapers, summarizeLibrary, type LibraryPaper } from "./papers";
import { samplePapers } from "./sample-library";

const paper = (overrides: Partial<LibraryPaper>): LibraryPaper => ({
  id: "p",
  title: "A title",
  authors: "A. Author",
  tags: [],
  personCount: 0,
  agentCount: 0,
  pendingCount: 0,
  ...overrides,
});

describe("summarizeLibrary", () => {
  it("says the library is empty", () => {
    expect(summarizeLibrary([])).toBe("還沒有論文");
  });

  it("counts papers and pending agent captures", () => {
    expect(summarizeLibrary([paper({ pendingCount: 3 }), paper({ pendingCount: 4 }), paper({})])).toBe("3 篇，7 筆 AI 擷取待確認");
  });

  it("leaves out the pending part when nothing is pending", () => {
    expect(summarizeLibrary([paper({})])).toBe("1 篇");
  });
});

describe("matchPapers", () => {
  const papers = [
    paper({ id: "a", title: "Physics-informed neural networks", authors: "S. Chen", doi: "10.1/abc", tags: ["PINN"] }),
    paper({ id: "b", title: "鉛鉍共晶冷卻劑的腐蝕", authors: "王志遠", tags: ["鉛冷快堆"] }),
  ];

  it("returns everything for an empty or blank query", () => {
    expect(matchPapers(papers, "").map((each) => each.id)).toEqual(["a", "b"]);
    expect(matchPapers(papers, "   ").map((each) => each.id)).toEqual(["a", "b"]);
  });

  it("matches title, author, DOI and tag, ignoring case", () => {
    expect(matchPapers(papers, "physics").map((each) => each.id)).toEqual(["a"]);
    expect(matchPapers(papers, "王志遠").map((each) => each.id)).toEqual(["b"]);
    expect(matchPapers(papers, "10.1/ABC").map((each) => each.id)).toEqual(["a"]);
    expect(matchPapers(papers, "鉛冷").map((each) => each.id)).toEqual(["b"]);
  });

  it("needs every word to match", () => {
    expect(matchPapers(papers, "chen pinn").map((each) => each.id)).toEqual(["a"]);
    expect(matchPapers(papers, "chen 王").map((each) => each.id)).toEqual([]);
  });
});

describe("samplePapers", () => {
  it("has unique ids and only non-negative counts", () => {
    expect(new Set(samplePapers.map((each) => each.id)).size).toBe(samplePapers.length);
    for (const each of samplePapers) {
      expect(Math.min(each.personCount, each.agentCount, each.pendingCount)).toBeGreaterThanOrEqual(0);
    }
  });
});
