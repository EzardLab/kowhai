import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { detectExportFormat, parseZoteroExport } from "./zotero-export";
import { fixtureText } from "./testing";

describe("parseZoteroExport", () => {
  it.each(["zotero/library.json", "zotero/library.bib"])("reads all 20 papers from %s", (path) => {
    const result = parseZoteroExport(fixtureText(path), path);
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(result.problems).toEqual([]);
    expect(result.papers).toHaveLength(20);
    const byTitle = new Map(result.papers.map((paper) => [paper.csl.title, paper]));
    expect(byTitle.get("Deep learning")).toMatchObject({
      doi: "10.1038/nature14539",
      csl: { "container-title": "Nature", volume: "521", page: "436-444", author: [{ family: "LeCun", given: "Yann" }, { family: "Bengio" }, { family: "Hinton" }] },
    });
    expect(byTitle.get("Attention Is All You Need")).toMatchObject({ doi: "10.48550/arxiv.1706.03762", arxivId: "1706.03762" });
    expect(byTitle.get("The Large N Limit of Superconformal Field Theories and Supergravity")).toMatchObject({ arxivId: "hep-th/9711200" });
    expect(byTitle.get("Large eddy simulation of thermal striping in a sodium T-junction")?.csl["author"]).toEqual([
      { family: "Author6", given: "Test" },
      { family: "Chen", given: "Li" },
    ]);
    expect(byTitle.get("Reduced-order modelling of natural circulation in a lead-cooled fast reactor")?.csl["author"]).toEqual([
      { family: "Author5", given: "Test" },
      { family: "Müller", given: "Jörg" },
    ]);
    for (const paper of result.papers) {
      expect(paper.csl).not.toHaveProperty("file");
      expect(paper.csl).not.toHaveProperty("id");
    }
  });

  it("gives the same papers from both formats", () => {
    const json = parseZoteroExport(fixtureText("zotero/library.json"));
    const bib = parseZoteroExport(fixtureText("zotero/library.bib"));
    if (!json.ok || !bib.ok) {
      throw new Error("fixture did not parse");
    }
    const summary = (papers: typeof json.papers) =>
      papers.map((paper) => ({ title: paper.csl.title, doi: paper.doi, arxivId: paper.arxivId })).sort((a, b) => a.title.localeCompare(b.title));
    expect(summary(bib.papers)).toEqual(summary(json.papers));
  });

  it("keeps the good BibTeX entries and names the broken one", () => {
    const result = parseZoteroExport(fixtureText("zotero/broken.bib"), "broken.bib");
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(result.papers).toHaveLength(1);
    expect(result.papers[0]).toMatchObject({
      doi: "10.5555/kowhai.good",
      csl: { "container-title": "Nuclear Engineering and Design", author: [{ family: "Shih", given: "Ezra" }, { family: "International Atomic Energy Agency" }] },
    });
    expect(result.problems.map((problem) => problem.where)).toEqual(["broken_2021"]);
  });

  it("reports each unreadable CSL JSON item and keeps the rest", () => {
    const result = parseZoteroExport(fixtureText("zotero/messy.json"));
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(result.papers.map((paper) => paper.csl)).toEqual([
      { type: "article-journal", title: "A title with a line break", DOI: "10.5555/KOWHAI.MESSY", issued: { "date-parts": [[2021]] } },
      { type: "document", title: "Unknown type", ISSN: "1234-5678, 8765-4321", author: [{ literal: "Only Given" }] },
    ]);
    expect(result.papers[0]?.doi).toBe("10.5555/kowhai.messy");
    expect(result.problems).toEqual([
      { where: "item 2", message: "Missing title" },
      { where: "item 4", message: "Not a CSL item" },
    ]);
  });

  it("says when a file is not an export", () => {
    expect(parseZoteroExport("hello")).toEqual({ ok: false, message: "This file is not a BibTeX, CSL JSON or Zotero RDF export." });
    expect(parseZoteroExport("[1, 2", "x.json").ok).toBe(false);
    expect(detectExportFormat("\uFEFF  [ ]")).toBe("csl-json");
    expect(detectExportFormat("% comment\n@article{a,}")).toBe("bibtex");
  });

  const safeText = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ,.:-]{0,60}[A-Za-z0-9]$/).filter((text) => !text.includes("  ") && !text.includes("--"));

  it("round-trips any title and DOI written as BibTeX", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(safeText, fc.integer({ min: 1000, max: 99_999 }), fc.integer({ min: 1900, max: 2030 })), { minLength: 1, maxLength: 8 }), (entries) => {
        const bib = entries.map(([title, n, year], index) => `@article{key${index},\n  title = {${title}},\n  doi = {10.5555/T${n}},\n  year = {${year}},\n}\n`).join("\n");
        const result = parseZoteroExport(bib, "x.bib");
        expect(result.ok && result.papers.map((paper) => [paper.csl.title, paper.doi, paper.csl["issued"]])).toEqual(
          entries.map(([title, n, year]) => [title, `10.5555/t${n}`, { "date-parts": [[year]] }]),
        );
      }),
      { numRuns: 50 },
    );
  });

  it("round-trips any title and DOI written as CSL JSON", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.string({ minLength: 1 }).filter((title) => title.trim() !== ""), fc.integer({ min: 1000, max: 99_999 })), { maxLength: 8 }), (entries) => {
        const json = JSON.stringify(entries.map(([title, n]) => ({ type: "article", title, DOI: `10.5555/T${n}` })));
        const result = parseZoteroExport(json, "x.json");
        expect(result.ok && result.papers.map((paper) => [paper.csl.title, paper.doi])).toEqual(
          entries.map(([title, n]) => [title.replace(/\s+/g, " ").trim(), `10.5555/t${n}`]),
        );
      }),
    );
  });
});
