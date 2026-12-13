import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ImportedPaper } from "./csl";
import { paperKeys, planImport, titleKey } from "./dedupe";

const paper = (title: string, extra: Partial<ImportedPaper> = {}, year?: number): ImportedPaper => ({
  csl: { type: "article", title, ...(year === undefined ? {} : { issued: { "date-parts": [[year]] } }) },
  ...extra,
});

describe("planImport", () => {
  it("skips papers already in the library by DOI, arXiv id or title and year", () => {
    const existing = [paper("Deep learning", { doi: "10.1038/nature14539" }), paper("Attention", { arxivId: "1706.03762" }), paper("Old Paper", {}, 1999)];
    const plan = planImport(existing, [
      paper("Deep Learning (accepted version)", { doi: "10.1038/NATURE14539" }),
      paper("Attention Is All You Need", { doi: "10.48550/arxiv.1706.03762", arxivId: "1706.03762" }),
      paper("old paper!", {}, 1999),
      paper("Old Paper", {}, 2000),
      paper("New", { doi: "10.5555/new" }),
      paper("New again", { doi: "10.5555/NEW" }),
    ]);
    expect(plan.add.map((item) => item.csl.title)).toEqual(["Old Paper", "New"]);
    expect(plan.duplicates.map((item) => [item.paper.csl.title, item.matches, item.key])).toEqual([
      ["Deep Learning (accepted version)", "library", "doi:10.1038/nature14539"],
      ["Attention Is All You Need", "library", "arxiv:1706.03762"],
      ["old paper!", "library", "title:old paper|1999"],
      ["New again", "earlier-in-file", "doi:10.5555/new"],
    ]);
  });

  it("treats accents and punctuation in titles as the same", () => {
    expect(titleKey(paper("Müller's  Method—Revisited", {}, 2020).csl)).toBe(titleKey(paper("mullers method revisited", {}, 2020).csl));
    expect(paperKeys(paper("x", { doi: "10.1/x" }))).toEqual(["doi:10.1/x"]);
  });

  const doiPaper = fc.integer({ min: 0, max: 30 }).map((n) => paper(`Paper ${n}`, { doi: `10.5555/p${n}` }));

  it("adds each paper once, whatever the order and repeats", () => {
    fc.assert(
      fc.property(fc.array(doiPaper), fc.array(doiPaper), (existing, incoming) => {
        const plan = planImport(existing, incoming);
        const keys = (items: readonly ImportedPaper[]) => items.map((item) => item.doi);
        const added = keys(plan.add);
        expect(new Set(added).size).toBe(added.length);
        expect(added.filter((doi) => keys(existing).includes(doi))).toEqual([]);
        expect(plan.add.length + plan.duplicates.length).toBe(incoming.length);
        expect(new Set([...keys(existing), ...added])).toEqual(new Set([...keys(existing), ...keys(incoming)]));
        expect(planImport([...existing, ...plan.add], incoming).add).toEqual([]);
      }),
    );
  });
});
