import { describe, expect, it } from "vitest";
import { isLibrarySearchResults, isPdfTextSearchResults, isSearchHit, matchesAll, maxQueryLength, parseSearchQuery, queryWords, snippetOf } from "./search";

const snippet = { before: "a ", match: "b", after: " c" };

describe("parseSearchQuery", () => {
  it("takes trimmed text up to the length limit", () => {
    expect(parseSearchQuery("  thermal  ")).toBe("thermal");
    expect(parseSearchQuery("熱傳")).toBe("熱傳");
    expect(parseSearchQuery("x".repeat(maxQueryLength))).toBe("x".repeat(maxQueryLength));
  });

  it("refuses empty text, overlong text and anything that is not text", () => {
    expect(parseSearchQuery("   ")).toBeUndefined();
    expect(parseSearchQuery("x".repeat(maxQueryLength + 1))).toBeUndefined();
    expect(parseSearchQuery(3)).toBeUndefined();
    expect(parseSearchQuery(null)).toBeUndefined();
  });
});

describe("matching", () => {
  it("splits the query into lower-case words", () => {
    expect(queryWords("  Digital   TWIN ")).toEqual(["digital", "twin"]);
  });

  it("needs every word, in any order and case", () => {
    expect(matchesAll("A reduced-order Digital Twin", queryWords("twin digital"))).toBe(true);
    expect(matchesAll("A reduced-order Digital Twin", queryWords("twin heat"))).toBe(false);
    expect(matchesAll("熱傳導的數位分身", queryWords("數位"))).toBe(true);
    expect(matchesAll("anything", [])).toBe(false);
  });

  it("cuts a snippet around the first word found and marks the cut ends", () => {
    const text = `${"a".repeat(60)} the outlet\n temperature ${"b".repeat(100)}`;
    const found = snippetOf(text, queryWords("temperature outlet"), 10);
    expect(found?.match).toBe("outlet");
    expect(found?.before).toBe("…aaaaa the ");
    expect(found?.after.startsWith(" temperature")).toBe(true);
    expect(found?.after.endsWith("…")).toBe(true);
  });

  it("keeps the text's own case in the snippet and does not cut short text", () => {
    expect(snippetOf("The Twin", queryWords("twin"))).toEqual({ before: "The ", match: "Twin", after: "" });
    expect(snippetOf("nothing here", queryWords("twin"))).toBeUndefined();
  });
});

describe("result guards", () => {
  it("accepts each kind of hit with its own fields", () => {
    const base = { paperId: "p1", paperTitle: "Twin", snippet };
    expect(isSearchHit({ ...base, kind: "paper", field: "authors" })).toBe(true);
    expect(isSearchHit({ ...base, kind: "highlight", annotationId: "a1", page: 0 })).toBe(true);
    expect(isSearchHit({ ...base, kind: "note" })).toBe(true);
    expect(isSearchHit({ ...base, kind: "claim", claimId: "c1", page: 2, confirmed: false })).toBe(true);
    expect(isSearchHit({ ...base, kind: "pdf-text", page: 5 })).toBe(true);
  });

  it("refuses hits with missing or wrong fields", () => {
    const base = { paperId: "p1", paperTitle: "Twin", snippet };
    expect(isSearchHit({ ...base, kind: "paper", field: "venue" })).toBe(false);
    expect(isSearchHit({ ...base, kind: "highlight", annotationId: "", page: 0 })).toBe(false);
    expect(isSearchHit({ ...base, kind: "claim", claimId: "c1", page: -1, confirmed: true })).toBe(false);
    expect(isSearchHit({ ...base, kind: "claim", claimId: "c1", page: 1 })).toBe(false);
    expect(isSearchHit({ ...base, kind: "pdf-text", page: 1.5 })).toBe(false);
    expect(isSearchHit({ ...base, kind: "web", page: 1 })).toBe(false);
    expect(isSearchHit({ paperId: "p1", paperTitle: "Twin", kind: "note" })).toBe(false);
  });

  it("checks whole result sets", () => {
    const hit = { paperId: "p1", paperTitle: "Twin", snippet, kind: "note" };
    expect(isLibrarySearchResults({ query: "twin", hits: [hit] })).toBe(true);
    expect(isLibrarySearchResults({ query: "twin", hits: [{}] })).toBe(false);
    expect(isPdfTextSearchResults({ query: "twin", hits: [], searched: 2, skipped: 1 })).toBe(true);
    expect(isPdfTextSearchResults({ query: "twin", hits: [] })).toBe(false);
  });
});
