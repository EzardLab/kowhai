import { describe, expect, it } from "vitest";
import { splitPdfText } from "./page-text";

describe("splitPdfText", () => {
  it("splits pdftotext output on form feeds and keeps empty pages in place", () => {
    expect(splitPdfText("one\n\fthree?\f\fpage four\n\f")).toEqual(["one\n", "three?", "", "page four\n"]);
  });

  it("drops only trailing blank pages", () => {
    expect(splitPdfText("a\f  \n\f")).toEqual(["a"]);
  });

  it("turns Windows line ends into plain line ends", () => {
    expect(splitPdfText("a\r\nb\fc")).toEqual(["a\nb", "c"]);
  });

  it("returns no pages for empty text", () => {
    expect(splitPdfText("")).toEqual([]);
  });
});
