import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkQuote, normalizeForQuote } from "./quote-check";

const pages = [
  "Digital twins of nuclear plants are mostly offline simulators today.",
  "The reduced-order model reproduced the coolant tempera-\nture within 0.4 K over 1,200 hours of plant data, while the full CFD model took three days per case.",
  "We found the “efﬁciency” of the surrogate to be 40 times higher than the reference solver.",
];

describe("checkQuote", () => {
  it("matches a quote copied exactly on the claimed page", () => {
    const quote = "mostly offline simulators today";
    const result = checkQuote(quote, 1, pages);
    expect(result.kind).toBe("matched");
    if (result.kind === "matched") {
      expect(pages[0]?.slice(result.start, result.end)).toBe(quote);
    }
  });

  it("ignores case, spacing, line-break hyphens, ligatures and curly quotes", () => {
    expect(checkQuote("reproduced the coolant  temperature within 0.4 K", 2, pages).kind).toBe("matched");
    expect(checkQuote("REDUCED ORDER MODEL", 2, pages).kind).toBe("matched");
    expect(checkQuote("found the \"efficiency\" of the surrogate", 3, pages).kind).toBe("matched");
  });

  it("returns the range in the original page text", () => {
    const result = checkQuote("coolant temperature within 0.4 K", 2, pages);
    expect(result).toMatchObject({ kind: "matched", page: 2 });
    if (result.kind === "matched") {
      expect(pages[1]?.slice(result.start, result.end)).toBe("coolant tempera-\nture within 0.4 K");
    }
  });

  it("matches the parts around an ellipsis in order", () => {
    expect(checkQuote("The reduced-order model reproduced … over 1,200 hours of plant data", 2, pages).kind).toBe("matched");
    expect(checkQuote("over 1,200 hours of plant data ... The reduced-order model", 2, pages).kind).toBe("not-found");
  });

  it("flags a quote that sits on another page", () => {
    expect(checkQuote("40 times higher than the reference solver", 1, pages)).toMatchObject({ kind: "other-page", claimedPage: 1, page: 3 });
  });

  it("flags a quote that is not in the paper", () => {
    expect(checkQuote("the surrogate was 100 times faster than CFD", 3, pages)).toEqual({ kind: "not-found", claimedPage: 3 });
  });

  it("flags quotes too short to prove anything", () => {
    expect(checkQuote("the model", 2, pages).kind).toBe("too-short");
    expect(checkQuote("“ ”", 2, pages).kind).toBe("too-short");
    expect(checkQuote("reduced-order model ... K", 2, pages).kind).toBe("too-short");
  });

  it("searches every page when the claimed page does not exist", () => {
    expect(checkQuote("mostly offline simulators today", 99, pages)).toMatchObject({ kind: "other-page", page: 1 });
    expect(checkQuote("mostly offline simulators today", 0, [])).toEqual({ kind: "not-found", claimedPage: 0 });
  });

  it("finds any long enough passage of a page, however its spacing and case are changed", () => {
    const words = fc.array(fc.stringMatching(/^[A-Za-z0-9,.;()]{1,10}$/), { minLength: 1, maxLength: 60 });
    fc.assert(
      fc.property(words, fc.nat(), fc.nat(), fc.boolean(), (list, a, b, upper) => {
        const page = list.join(" ");
        const from = a % page.length;
        const to = from + 1 + (b % (page.length - from));
        const passage = page.slice(from, to);
        fc.pre(normalizeForQuote(passage).text.length >= 12 && !/\.\s*\.\s*\./u.test(passage));
        const quote = (upper ? passage.toUpperCase() : passage).replaceAll(" ", "\n  ");
        const result = checkQuote(quote, 1, [page]);
        return result.kind === "matched" && normalizeForQuote(page.slice(result.start, result.end)).text === normalizeForQuote(passage).text;
      }),
      { numRuns: 300 },
    );
  });

  it("keeps every original index in range", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 80 }), (text) => {
        const { text: out, origin } = normalizeForQuote(text);
        return origin.length === out.length && origin.every((at, i) => at >= 0 && at < text.length && (i === 0 || at >= (origin[i - 1] ?? 0)));
      }),
      { numRuns: 300 },
    );
  });
});
