import { describe, expect, it } from "vitest";
import { formatColumnWidths, minColumnWidth, minTitleWidth, moveBorder, parseColumnWidths } from "./column-widths";

const measured = { title: 400, pdf: 56, author: 144, year: 48, venue: 160 };

describe("moveBorder", () => {
  it("gives the column on the left what the column on the right loses", () => {
    expect(moveBorder({}, measured, "year", -30)).toEqual({ pdf: 56, author: 114, year: 78, venue: 160 });
    expect(moveBorder({}, measured, "venue", 50)).toEqual({ pdf: 56, author: 144, year: 98, venue: 110 });
  });

  it("leaves the title out, because it takes the space that is left", () => {
    expect(moveBorder({}, measured, "pdf", -20)).toEqual({ pdf: 76, author: 144, year: 48, venue: 160 });
  });

  it("stops when either column reaches its smallest width", () => {
    expect(moveBorder({}, measured, "author", 1000)).toEqual({ pdf: 56 + 144 - minColumnWidth, author: minColumnWidth, year: 48, venue: 160 });
    expect(moveBorder({}, measured, "author", -1000)).toEqual({ pdf: minColumnWidth, author: 144 + 56 - minColumnWidth, year: 48, venue: 160 });
    expect(moveBorder({}, measured, "pdf", -1000)).toEqual({ pdf: 56 + 400 - minTitleWidth, author: 144, year: 48, venue: 160 });
  });

  it("keeps the saved width of a column that is hidden in a narrow list", () => {
    expect(moveBorder({ venue: 220 }, { ...measured, venue: 0 }, "year", 5)).toEqual({ pdf: 56, author: 149, year: 43, venue: 220 });
  });

  it("trades with the nearest shown column on the left when the one next to it is hidden", () => {
    expect(moveBorder({}, { ...measured, author: 0 }, "year", -10)).toEqual({ pdf: 46, year: 58, venue: 160 });
    expect(moveBorder({}, { ...measured, pdf: 0 }, "author", -20)).toEqual({ author: 164, year: 48, venue: 160 });
  });

  it("does not move a border whose column is hidden", () => {
    expect(moveBorder({ venue: 220 }, { ...measured, venue: 0 }, "venue", -5)).toEqual({ venue: 220 });
  });
});

describe("saved column widths", () => {
  it("come back as they were saved", () => {
    const widths = { pdf: 60, author: 200, venue: 90 };
    expect(parseColumnWidths(formatColumnWidths(widths))).toEqual(widths);
    expect(parseColumnWidths(formatColumnWidths({}))).toEqual({});
  });

  it("ignore anything that is not a known column with a usable width", () => {
    expect(parseColumnWidths(null)).toEqual({});
    expect(parseColumnWidths("title:300,author:wide,year:2,venue:99999,pdf:70,pdf,:5")).toEqual({ pdf: 70 });
  });
});
