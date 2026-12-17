import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arxivDoi, arxivIdFromDoi, doiPattern, findIdentifiers, findIdentifiersInOrder, normalizeArxivId, normalizeDoi, parseIdentifier } from "./identifiers";

const doiSuffix = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9._\-/()]{0,40}[A-Za-z0-9]$/).filter((suffix) => {
  const opens = (suffix.match(/\(/g) ?? []).length;
  const closes = (suffix.match(/\)/g) ?? []).length;
  return opens === closes && !suffix.includes("//");
});
const doi = fc.tuple(fc.integer({ min: 1000, max: 999_999_999 }), doiSuffix).map(([prefix, suffix]) => `10.${prefix}/${suffix}`);
const newArxiv = fc
  .tuple(fc.integer({ min: 7, max: 30 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 0, max: 99_999 }))
  .map(([year, month, number]) => `${String(year).padStart(2, "0")}${String(month).padStart(2, "0")}.${String(number).padStart(5, "0")}`);
const oldArxiv = fc
  .tuple(fc.constantFrom("hep-th", "astro-ph", "cond-mat", "math.AG", "nucl-th", "quant-ph"), fc.integer({ min: 0, max: 9_999_999 }))
  .map(([archive, number]) => `${archive}/${String(number).padStart(7, "0")}`);
const arxivId = fc.oneof(newArxiv, oldArxiv);

describe("normalizeDoi", () => {
  it.each([
    ["10.1038/nature14539", "10.1038/nature14539"],
    ["doi:10.1038/NATURE14539", "10.1038/nature14539"],
    ["DOI: 10.1038/nature14539", "10.1038/nature14539"],
    ["https://doi.org/10.1038/nature14539", "10.1038/nature14539"],
    ["http://dx.doi.org/10.1038/nature14539.", "10.1038/nature14539"],
    ["https://doi.org/10.1016%2FS0140-6736(20)30183-5", "10.1016/s0140-6736(20)30183-5"],
    ["(see 10.1016/S0140-6736(20)30183-5)", undefined],
    ["10.1016/S0140-6736(20)30183-5).", "10.1016/s0140-6736(20)30183-5"],
    ["not a doi", undefined],
    ["10.12/too-short-prefix", undefined],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeDoi(input)).toBe(expected);
  });

  it("gives the same DOI back from any of its written forms", () => {
    fc.assert(
      fc.property(doi, fc.constantFrom("", "doi:", "https://doi.org/", "http://dx.doi.org/"), fc.constantFrom("", ".", ",", ";"), (value, prefix, end) => {
        const normalized = normalizeDoi(`${prefix}${value}${end}`);
        expect(normalized).toBe(value.toLowerCase());
        expect(normalized).toMatch(doiPattern);
        expect(normalizeDoi(normalized ?? "")).toBe(normalized);
      }),
    );
  });
});

describe("normalizeArxivId", () => {
  it.each([
    ["1706.03762", { arxivId: "1706.03762" }],
    ["arXiv:1706.03762v7", { arxivId: "1706.03762", version: 7 }],
    ["https://arxiv.org/abs/1706.03762v2", { arxivId: "1706.03762", version: 2 }],
    ["https://arxiv.org/pdf/1706.03762v2.pdf", { arxivId: "1706.03762", version: 2 }],
    ["hep-th/9711200", { arxivId: "hep-th/9711200" }],
    ["arXiv:HEP-TH/9711200v3", { arxivId: "hep-th/9711200", version: 3 }],
    ["math.ag/0101001", { arxivId: "math.AG/0101001" }],
    ["1706.037", undefined],
    ["0704.0001", { arxivId: "0704.0001" }],
    ["arxiv", undefined],
  ])("%s", (input, expected) => {
    expect(normalizeArxivId(input)).toEqual(expected);
  });

  it("round-trips through the arXiv DOI", () => {
    fc.assert(
      fc.property(arxivId, fc.option(fc.integer({ min: 1, max: 20 }), { nil: undefined }), (id, version) => {
        const written = version === undefined ? `arXiv:${id}` : `arXiv:${id}v${version}`;
        const normalized = normalizeArxivId(written);
        expect(normalized?.arxivId).toBe(id);
        expect(normalized?.version).toBe(version);
        expect(arxivIdFromDoi(arxivDoi(id))).toBe(id);
        expect(arxivIdFromDoi(arxivDoi(id).toUpperCase())).toBe(id);
      }),
    );
  });
});

describe("parseIdentifier", () => {
  it("reads an arXiv DOI as an arXiv id", () => {
    expect(parseIdentifier("10.48550/arXiv.1706.03762")).toEqual({ kind: "arxiv", arxivId: "1706.03762" });
  });

  it("reads a DOI and a bare arXiv id", () => {
    expect(parseIdentifier(" https://doi.org/10.1103/PhysRevLett.116.061102 ")).toEqual({ kind: "doi", doi: "10.1103/physrevlett.116.061102" });
    expect(parseIdentifier("2301.00001v1")).toEqual({ kind: "arxiv", arxivId: "2301.00001", version: 1 });
    expect(parseIdentifier("Deep learning")).toBeUndefined();
  });
});

describe("findIdentifiers", () => {
  it("finds the arXiv stamp and the DOI on a first page", () => {
    const page = [
      "arXiv:1706.03762v7 [cs.CL] 2 Aug 2023",
      "Attention Is All You Need",
      "Published in Nature 521, 436–444 (2015). https://doi.org/10.1038/nature14539.",
      "See also doi:10.48550/arXiv.1706.03762 and (10.1016/S0140-6736(20)30183-5).",
    ].join("\n");
    expect(findIdentifiers(page)).toEqual([
      { kind: "arxiv", arxivId: "1706.03762", version: 7 },
      { kind: "doi", doi: "10.1038/nature14539" },
      { kind: "doi", doi: "10.1016/s0140-6736(20)30183-5" },
    ]);
  });

  it("lists identifiers in the order they appear in the text", () => {
    expect(findIdentifiersInOrder("Cites doi:10.5555/first, then arXiv:1409.0473, then doi:10.5555/last.")).toEqual([
      { kind: "doi", doi: "10.5555/first" },
      { kind: "arxiv", arxivId: "1409.0473" },
      { kind: "doi", doi: "10.5555/last" },
    ]);
  });

  it("lists every arXiv id before the DOIs", () => {
    expect(findIdentifiers("Cites doi:10.5555/first, then arXiv:1409.0473.")).toEqual([
      { kind: "arxiv", arxivId: "1409.0473" },
      { kind: "doi", doi: "10.5555/first" },
    ]);
  });

  it("does not read a bare number as an arXiv id", () => {
    expect(findIdentifiers("Table 1706.03762 shows")).toEqual([]);
  });

  it("finds every DOI placed in running text", () => {
    fc.assert(
      fc.property(fc.array(doi, { minLength: 1, maxLength: 4 }), fc.constantFrom(" ", "\n", "; "), (dois, separator) => {
        const text = dois.map((value, index) => `ref ${index} doi: ${value}.`).join(separator);
        const found = findIdentifiers(text).flatMap((identifier) => (identifier.kind === "doi" ? [identifier.doi] : [`10.48550/arxiv.${identifier.arxivId}`]));
        expect(new Set(found)).toEqual(new Set(dois.map((value) => value.toLowerCase())));
      }),
    );
  });
});
