import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cleanCslItem } from "./csl";

describe("cleanCslItem", () => {
  it("keeps CSL variables and drops Crossref bookkeeping", () => {
    const result = cleanCslItem({
      type: "journal-article",
      title: ["Deep  learning\n"],
      DOI: "10.1038/NATURE14539",
      ISSN: ["0028-0836", "1476-4687"],
      author: [{ given: "Yann", family: "LeCun", sequence: "first", affiliation: [] }],
      issued: { "date-parts": [["2015", "5", "27"]] },
      indexed: { "date-parts": [[2026, 12, 1]] },
      reference: [{ key: "ref1" }],
      license: [{ URL: "https://example.org" }],
      "is-referenced-by-count": 75000,
    });
    expect(result).toEqual({
      ok: true,
      paper: {
        doi: "10.1038/nature14539",
        csl: {
          type: "article-journal",
          title: "Deep learning",
          DOI: "10.1038/NATURE14539",
          ISSN: "0028-0836, 1476-4687",
          author: [{ given: "Yann", family: "LeCun" }],
          issued: { "date-parts": [[2015, 5, 27]] },
        },
      },
    });
  });

  it("finds the arXiv id in a Zotero preprint's number, note or URL", () => {
    const fromNumber = cleanCslItem({ type: "article", title: "T", number: "arXiv:1706.03762" });
    const fromNote = cleanCslItem({ type: "article", title: "T", note: "arXiv: hep-th/9711200" });
    const fromUrl = cleanCslItem({ type: "article", title: "T", URL: "http://arxiv.org/abs/2301.00001v2" });
    expect(fromNumber.ok && fromNumber.paper.arxivId).toBe("1706.03762");
    expect(fromNote.ok && fromNote.paper.arxivId).toBe("hep-th/9711200");
    expect(fromUrl.ok && fromUrl.paper.arxivId).toBe("2301.00001");
  });

  it("treats a type named like an object method as unknown", () => {
    for (const type of ["valueOf", "toString", "constructor", "__proto__", "hasOwnProperty"]) {
      const result = cleanCslItem({ type, title: "T" });
      expect(result.ok && result.paper.csl.type).toBe("document");
    }
  });

  it("refuses an item without a title", () => {
    expect(cleanCslItem({ type: "book" })).toEqual({ ok: false, message: "Missing title" });
    expect(cleanCslItem("text")).toEqual({ ok: false, message: "Not a CSL item" });
  });

  it("always gives a CSL type, a non-empty title and JSON that survives a round trip", () => {
    fc.assert(
      fc.property(fc.dictionary(fc.constantFrom("type", "title", "author", "issued", "DOI", "ISSN", "page", "note", "x-other"), fc.jsonValue()), (raw) => {
        const result = cleanCslItem(raw);
        if (!result.ok) {
          return;
        }
        expect(result.paper.csl.title.trim()).not.toBe("");
        expect(typeof result.paper.csl.type).toBe("string");
        expect(Object.keys(result.paper.csl)).not.toContain("x-other");
        expect(structuredClone(result.paper.csl)).toEqual(result.paper.csl);
      }),
    );
  });
});
