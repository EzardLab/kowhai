import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { collapseWhitespace, quoteContextLength, quoteFor, quoteMatches } from "./quote";

const page = "Kowhai is a paper library.\nPeople and agents read papers together,\nand every claim keeps its quote.";

describe("quoteFor", () => {
  it("takes the words around the quote from the page text", () => {
    expect(quoteFor("People and agents read", page)).toEqual({
      exact: "People and agents read",
      prefix: "Kowhai is a paper library. ",
      suffix: " papers together, and every clai",
    });
  });

  it("finds a quote whose line breaks differ from the page text", () => {
    const quote = quoteFor("read papers\n together", page);
    expect(quote?.exact).toBe("read papers together");
    expect(quote?.prefix.endsWith("People and agents ")).toBe(true);
    expect(quote?.suffix.startsWith(", and every")).toBe(true);
  });

  it("finds a quote when the reader dropped the spaces between words", () => {
    const quote = quoteFor("readpapers", page);
    expect(quote?.prefix.endsWith("agents ")).toBe(true);
    expect(quote?.suffix.startsWith(" together")).toBe(true);
  });

  it("keeps the quote without context when the page text is unknown or does not contain it", () => {
    expect(quoteFor("People", undefined)).toEqual({ exact: "People", prefix: "", suffix: "" });
    expect(quoteFor("not on this page", page)).toEqual({ exact: "not on this page", prefix: "", suffix: "" });
  });

  it("returns nothing for an empty quote", () => {
    expect(quoteFor(" \n ", page)).toBeUndefined();
  });

  it("puts any piece of the page back together as prefix + exact + suffix", () => {
    const word = fc.string({ unit: fc.constantFrom("a", "b", "c", "x", "y"), minLength: 1, maxLength: 8 });
    const space = fc.constantFrom(" ", "\n", "  ", "\t");
    fc.assert(
      fc.property(fc.array(fc.tuple(word, space), { minLength: 1, maxLength: 40 }), fc.nat(), fc.nat(), (parts, a, b) => {
        const text = parts.map(([w, s]) => w + s).join("");
        const flat = collapseWhitespace(text);
        const start = a % flat.length;
        const end = start + 1 + (b % (flat.length - start));
        const piece = flat.slice(start, end);
        const quote = quoteFor(piece, text);
        if (quote === undefined) {
          return piece.trim().length === 0;
        }
        const joined = quote.prefix + quote.exact + quote.suffix;
        return flat.includes(joined) && quote.prefix.length <= quoteContextLength && quote.suffix.length <= quoteContextLength && quoteMatches(quote, text);
      }),
    );
  });
});

describe("quoteMatches", () => {
  it("matches the same words with different spacing", () => {
    expect(quoteMatches({ exact: "agents read papers", prefix: "", suffix: "" }, "agents\nread   papers")).toBe(true);
  });

  it("does not match words that are gone from the page", () => {
    expect(quoteMatches({ exact: "agents read papers", prefix: "", suffix: "" }, "agents write papers")).toBe(false);
  });
});
