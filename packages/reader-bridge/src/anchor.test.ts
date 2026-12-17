import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { anchorQuote, findQuote, layoutText, pagesNearest, rectsForSpan, type LaidOutText, type PageLayout } from "./anchor";

const line = (str: string, y: number, x = 50, hasEOL = true): LaidOutText => ({ str, hasEOL, x, y, width: str.length * 5, height: 10 });

const page: PageLayout = {
  items: [line("Kowhai library. People and agents", 700), line("read papers together. People and", 688), line("agents read claims too.", 676)],
};

describe("findQuote", () => {
  it("finds words across a line break and ignores spacing", () => {
    const text = layoutText(page);
    const span = findQuote({ exact: "agents read papers", prefix: "", suffix: "" }, text);
    expect(span && text.slice(span.start, span.end)).toBe("agents\nread papers");
  });

  it("picks the occurrence whose surrounding words match", () => {
    const text = layoutText(page);
    const span = findQuote({ exact: "People and agents read", prefix: "papers together. ", suffix: " claims" }, text);
    expect(span && text.slice(span.start, span.end)).toBe("People and\nagents read");
    expect(span?.start).toBeGreaterThan(text.indexOf("together"));
  });

  it("returns nothing for missing or empty words", () => {
    expect(findQuote({ exact: "not here", prefix: "", suffix: "" }, layoutText(page))).toBeUndefined();
    expect(findQuote({ exact: "  ", prefix: "", suffix: "" }, layoutText(page))).toBeUndefined();
  });

  it("finds any piece of a page, with its context, at a span with the same words", () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-c ]{1,12}$/u), { minLength: 1, maxLength: 6 }), fc.nat(), fc.nat(), (strings, a, b) => {
        const layout: PageLayout = { items: strings.map((str, index) => line(str, 700 - index * 12)) };
        const text = layoutText(layout);
        const start = a % text.length;
        const end = start + 1 + (b % (text.length - start));
        const exact = text.slice(start, end);
        if (exact.trim() === "") {
          return true;
        }
        const span = findQuote({ exact, prefix: text.slice(Math.max(0, start - 32), start), suffix: text.slice(end, end + 32) }, text);
        const squeeze = (value: string) => value.replace(/\s/gu, "");
        return span !== undefined && squeeze(text.slice(span.start, span.end)) === squeeze(exact);
      }),
    );
  });
});

describe("rectsForSpan", () => {
  it("places the rectangle from the descent below the baseline to the ascent above it, as zotero/reader draws it", () => {
    const sample: PageLayout = { items: [{ str: "People and agents read this sentence together.", hasEOL: true, x: 72, y: 690, width: 252.156, height: 12 }] };
    const [rect] = rectsForSpan(sample, { start: 0, end: 22 });
    expect(rect?.[1]).toBe(687.516);
    expect(rect?.[3]).toBe(698.616);
  });

  it("covers part of one line with one rectangle", () => {
    const text = layoutText(page);
    const start = text.indexOf("People");
    expect(rectsForSpan(page, { start, end: start + "People".length })).toEqual([[50 + 16 * 5, 697.93, 50 + 22 * 5, 707.18]]);
  });

  it("gives one rectangle per line and joins pieces on the same line", () => {
    const split: PageLayout = { items: [line("agents ", 688, 50, false), line("read", 688, 85), line("more", 676)] };
    const text = layoutText(split);
    expect(rectsForSpan(split, { start: 0, end: text.length })).toEqual([
      [50, 685.93, 105, 695.18],
      [50, 673.93, 70, 683.18],
    ]);
  });
});

describe("pagesNearest", () => {
  it("starts at the page and moves outward", () => {
    expect(pagesNearest(2, 5)).toEqual([2, 3, 1, 4, 0]);
    expect(pagesNearest(7, 3)).toEqual([2, 1, 0]);
  });
});

describe("anchorQuote", () => {
  const pages: (PageLayout | undefined)[] = [{ items: [line("Nothing here.", 700)] }, undefined, page, { items: [line("People and agents read again", 700)] }];
  const layoutOf = (index: number) => Promise.resolve(pages[index]);

  it("finds the words on the nearest page that has them, with new rectangles and context", async () => {
    const anchor = await anchorQuote({ exact: "agents read papers", prefix: "", suffix: "" }, 0, pages.length, layoutOf);
    expect(anchor?.page).toBe(2);
    expect(anchor?.rects).toHaveLength(2);
    expect(anchor?.quote).toEqual({ exact: "agents read papers", prefix: "Kowhai library. People and ", suffix: " together. People and agents rea" });
  });

  it("prefers the stored page when the words are still there", async () => {
    const anchor = await anchorQuote({ exact: "People and agents read", prefix: "", suffix: "" }, 3, pages.length, layoutOf);
    expect(anchor?.page).toBe(3);
  });

  it("gives nothing when no page has the words", async () => {
    expect(await anchorQuote({ exact: "missing", prefix: "", suffix: "" }, 1, pages.length, layoutOf)).toBeUndefined();
  });
});
