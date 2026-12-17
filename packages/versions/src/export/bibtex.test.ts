import type { Paper } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { bibtexEntry, bibtexType, escapeBibtex, protectCase, toBibtex } from "./bibtex";
import { citationKeys } from "./citation-keys";

function paper(id: string, csl: Paper["csl"], extra: Partial<Paper> = {}): Paper {
  return { id, csl, addedBy: "m", addedAt: `2026-12-13T00:00:0${id.slice(-1)}Z`, ...extra };
}

describe("BibTeX", () => {
  it("writes a journal article with its authors, year, journal, pages and DOI", () => {
    const entry = bibtexEntry(
      paper("p1", {
        type: "article-journal",
        title: "Digital twins & reactor cores",
        author: [{ family: "Shih", given: "Ezard" }, { literal: "OECD Nuclear Energy Agency" }],
        issued: { "date-parts": [[2024, 5]] },
        "container-title": "Annals of Nuclear Energy",
        volume: "198",
        issue: 3,
        page: "110000-110012",
      }, { doi: "10.1016/j.anucene.2024.110000" }),
      "shih2024digital",
    );
    expect(entry).toBe(
      [
        "@article{shih2024digital,",
        "  title = {Digital twins \\& reactor cores},",
        "  author = {Shih, Ezard and {OECD Nuclear Energy Agency}},",
        "  journal = {Annals of Nuclear Energy},",
        "  year = {2024},",
        "  month = may,",
        "  volume = {198},",
        "  number = {3},",
        "  pages = {110000--110012},",
        "  doi = {10.1016/j.anucene.2024.110000}",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("writes the accessed date as urldate and keeps the DOI as the source wrote it", () => {
    const entry = bibtexEntry(
      paper("p3", {
        type: "webpage",
        title: "PyTorch documentation",
        URL: "https://pytorch.org/docs/",
        accessed: { "date-parts": [["2026", "3", "9"]] },
        issued: { "date-parts": [[2025, 13]] },
        DOI: "10.5555/ABC.Def",
      }, { doi: "10.5555/abc.def" }),
      "k",
    );
    expect(entry).toContain("urldate = {2026-03-09}");
    expect(entry).toContain("doi = {10.5555/ABC.Def}");
    expect(entry).toContain("year = {2025}");
    expect(entry).not.toContain("month");
  });

  it("adds the arXiv id as an eprint", () => {
    const entry = bibtexEntry(paper("p2", { type: "article", title: "Attention", author: [{ family: "Vaswani", given: "Ashish" }] }, { arxivId: "1706.03762" }), "k");
    expect(entry).toContain("@misc{k,");
    expect(entry).toContain("eprint = {1706.03762}");
    expect(entry).toContain("archiveprefix = {arXiv}");
  });

  it("maps CSL types to BibTeX types and falls back to misc", () => {
    expect(bibtexType("paper-conference")).toBe("inproceedings");
    expect(bibtexType("chapter")).toBe("incollection");
    expect(bibtexType("thesis")).toBe("phdthesis");
    expect(bibtexType("something-new")).toBe("misc");
  });

  it("escapes every special character and keeps braces balanced", () => {
    expect(escapeBibtex("50% of {x}_1 & $y# ~ ^ \\")).toBe("50\\% of \\{x\\}\\_1 \\& \\$y\\# \\~{} \\^{} \\textbackslash{}");
  });

  it("gives every paper a different citation key, also when author, year and word repeat", () => {
    const papers = [
      paper("p1", { type: "article", title: "The reactor", author: [{ family: "Müller" }], issued: { "date-parts": [[2020]] } }),
      paper("p2", { type: "article", title: "A reactor study", author: [{ family: "Muller" }], issued: { "date-parts": [[2020]] } }),
      paper("p3", { type: "article", title: "反應爐" }),
    ];
    const keys = citationKeys(papers);
    expect([...keys.values()]).toEqual(["muller2020reactora", "muller2020reactorb", "fanying"]);
    expect(toBibtex(papers, keys).match(/^@/gm)).toHaveLength(3);
  });

  it("writes Chinese names and titles in pinyin, reading surnames as surnames", () => {
    const keys = citationKeys([
      paper("p1", { type: "book", title: "統計學習方法", author: [{ family: "李", given: "航" }], issued: { "date-parts": [[2012]] } }),
      paper("p2", { type: "book", title: "家書", author: [{ literal: "曾國藩" }] }),
      paper("p3", { type: "article-journal", title: "基於 LSTM 的負載預測", author: [{ family: "單", given: "一" }], issued: { "date-parts": [[2020]] } }),
      paper("p4", { type: "article-journal", title: "Reactor safety", author: [{ family: "Shih" }, { family: "林" }] }),
      paper("p5", { type: "book", title: "工程力學", author: [{ family: "車", given: "大" }] }),
      paper("p6", { type: "book", title: "理論", author: [{ family: "尉遲", given: "恭" }] }),
    ]);
    expect([...keys.values()]).toEqual(["li2012tongji", "zengguofanjiashu", "shan2020lstm", "shihreactor", "chegongcheng", "yuchililun"]);
  });

  it("starts the key of a paper with no author with the first title word", () => {
    const keys = citationKeys([
      paper("p1", { type: "webpage", title: "The PyTorch documentation", issued: { "date-parts": [[2025]] } }),
      paper("p2", { type: "webpage", title: "PyTorch tutorials" }),
    ]);
    expect([...keys.values()]).toEqual(["pytorch2025", "pytorch"]);
  });

  it("writes a master's thesis as mastersthesis with its school and place", () => {
    const entry = bibtexEntry(
      paper("p4", {
        type: "thesis",
        genre: "Master's thesis",
        title: "A symbolic analysis of relay and switching circuits",
        author: [{ family: "Shannon", given: "Claude E." }],
        issued: { "date-parts": [[1940]] },
        publisher: "Massachusetts Institute of Technology",
        "publisher-place": "Cambridge, MA",
      }),
      "shannon1940symbolic",
    );
    expect(entry).toContain("@mastersthesis{shannon1940symbolic,");
    expect(entry).toContain("school = {Massachusetts Institute of Technology}");
    expect(entry).toContain("address = {Cambridge, MA}");
    expect(bibtexEntry(paper("p5", { type: "thesis", genre: "博士論文", title: "x" }), "k")).toContain("@phdthesis{k,");
  });

  it("keeps the title's capitals when a BibTeX style changes case", () => {
    expect(protectCase("Highly accurate protein structure prediction with AlphaFold")).toBe("Highly accurate protein structure prediction with {AlphaFold}");
    expect(protectCase("BERT: Pre-training of Deep Transformers")).toBe("{BERT:} {Pre-training} of {Deep} {Transformers}");
    expect(protectCase("Retrospective on optimization")).toBe("Retrospective on optimization");
    expect(protectCase("統計學習方法")).toBe("統計學習方法");
    expect(protectCase(escapeBibtex("Digital twins & \\LaTeX"))).toBe("Digital twins \\& {\\textbackslash{}LaTeX}");
  });
});
