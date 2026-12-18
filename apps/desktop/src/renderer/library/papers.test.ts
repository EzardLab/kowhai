import { describe, expect, it } from "vitest";
import { defaultSort, formatSort, matchPapers, nextSort, parseSort, sortPapers, summarizeLibrary, type LibraryPaper, type PaperSort } from "./papers";
import { samplePapers } from "./sample-library";

const paper = (overrides: Partial<LibraryPaper>): LibraryPaper => ({
  id: "p",
  title: "A title",
  authors: "A. Author",
  hasPdf: false,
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
    expect(summarizeLibrary([paper({ pendingCount: 3 }), paper({ pendingCount: 4 }), paper({})])).toBe("3 篇，0 篇有 PDF，7 筆 AI 擷取待確認");
  });

  it("leaves out the pending part when nothing is pending", () => {
    expect(summarizeLibrary([paper({ hasPdf: true }), paper({})])).toBe("2 篇，1 篇有 PDF");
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

describe("sortPapers", () => {
  const papers = [
    paper({ id: "first-added", title: "b: reactor kinetics", shortAuthors: "Ma 等", hasPdf: true, year: 2019, venue: "Ann. Nucl. Energy" }),
    paper({ id: "second-added", title: "Paper 10", shortAuthors: "Chen", year: 2025 }),
    paper({ id: "third-added", title: "A review", year: 2021, venue: "J. Comput. Phys." }),
    paper({ id: "fourth-added", title: "Paper 9", hasPdf: true, shortAuthors: "王志遠", year: 2025, venue: "核子科學" }),
    paper({ id: "fifth-added", title: "鉛鉍共晶冷卻劑", shortAuthors: "Abe 等" }),
  ];
  const ids = (sort: PaperSort) => sortPapers(papers, sort).map((each) => each.id);

  it("puts the most recently added paper first by default", () => {
    expect(ids(defaultSort)).toEqual(["fifth-added", "fourth-added", "third-added", "second-added", "first-added"]);
    expect(ids({ key: "added", direction: "asc" })).toEqual(["first-added", "second-added", "third-added", "fourth-added", "fifth-added"]);
  });

  it("sorts titles ignoring case and reading numbers as numbers", () => {
    expect(ids({ key: "title", direction: "asc" })).toEqual(["third-added", "first-added", "fourth-added", "second-added", "fifth-added"]);
    expect(ids({ key: "title", direction: "desc" })).toEqual(["fifth-added", "second-added", "fourth-added", "first-added", "third-added"]);
  });

  it("sorts by first author and keeps papers without authors last either way", () => {
    expect(ids({ key: "author", direction: "asc" })).toEqual(["fifth-added", "second-added", "first-added", "fourth-added", "third-added"]);
    expect(ids({ key: "author", direction: "desc" }).at(-1)).toBe("third-added");
  });

  it("sorts by year, breaks ties by the most recently added and keeps undated papers last", () => {
    expect(ids({ key: "year", direction: "desc" })).toEqual(["fourth-added", "second-added", "third-added", "first-added", "fifth-added"]);
    expect(ids({ key: "year", direction: "asc" })).toEqual(["first-added", "third-added", "fourth-added", "second-added", "fifth-added"]);
  });

  it("sorts by venue and keeps papers without one last", () => {
    expect(ids({ key: "venue", direction: "asc" }).slice(-2)).toEqual(["fifth-added", "second-added"]);
    expect(ids({ key: "venue", direction: "asc" })[0]).toBe("first-added");
  });

  it("groups papers with a PDF and papers with only a reference, most recently added first in each", () => {
    expect(ids({ key: "pdf", direction: "desc" })).toEqual(["fourth-added", "first-added", "fifth-added", "third-added", "second-added"]);
    expect(ids({ key: "pdf", direction: "asc" })).toEqual(["fifth-added", "third-added", "second-added", "fourth-added", "first-added"]);
  });

  it("does not change the list it is given", () => {
    sortPapers(papers, { key: "title", direction: "asc" });
    expect(papers.map((each) => each.id)[0]).toBe("first-added");
  });
});

describe("nextSort", () => {
  it("starts titles, authors and venues A to Z and years newest first", () => {
    expect(nextSort(defaultSort, "title")).toEqual({ key: "title", direction: "asc" });
    expect(nextSort(defaultSort, "author")).toEqual({ key: "author", direction: "asc" });
    expect(nextSort(defaultSort, "venue")).toEqual({ key: "venue", direction: "asc" });
    expect(nextSort(defaultSort, "year")).toEqual({ key: "year", direction: "desc" });
    expect(nextSort(defaultSort, "pdf")).toEqual({ key: "pdf", direction: "desc" });
  });

  it("flips the direction on a second click and goes back to the added order on a third", () => {
    const second = nextSort({ key: "title", direction: "asc" }, "title");
    expect(second).toEqual({ key: "title", direction: "desc" });
    expect(nextSort(second, "title")).toEqual(defaultSort);
    expect(nextSort({ key: "year", direction: "asc" }, "year")).toEqual(defaultSort);
  });
});

describe("parseSort", () => {
  it("reads back a saved sort and falls back to the default for anything else", () => {
    expect(parseSort(formatSort({ key: "year", direction: "asc" }))).toEqual({ key: "year", direction: "asc" });
    expect(parseSort(formatSort({ key: "title", direction: "desc" }))).toEqual({ key: "title", direction: "desc" });
    expect(parseSort(null)).toEqual(defaultSort);
    expect(parseSort("")).toEqual(defaultSort);
    expect(parseSort("colour:asc")).toEqual(defaultSort);
    expect(parseSort("title:sideways")).toEqual(defaultSort);
    expect(parseSort("title:asc:extra")).toEqual(defaultSort);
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
