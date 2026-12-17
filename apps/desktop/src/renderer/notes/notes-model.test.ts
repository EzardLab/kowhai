import type { Annotation, Paper } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { annotationQuoteContent, annotationText, pageLabel, paperByline } from "./notes-model";

const paper = (csl: Paper["csl"]): Paper => ({ id: "p", csl, addedBy: "owner", addedAt: "2026-12-13T00:00:00.000Z" });

const annotation = (fields: Partial<Annotation>): Annotation => ({
  id: "a-1",
  paperId: "p",
  kind: "highlight",
  page: 2,
  rects: [],
  color: "#F2B705",
  comment: "",
  visibility: "team",
  authorId: "owner",
  createdAt: "2026-12-13T00:00:00.000Z",
  updatedAt: "2026-12-13T00:00:00.000Z",
  replies: [],
  ...fields,
});

describe("paperByline", () => {
  it("names up to two authors, then the first with 等, and the year", () => {
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "Lin" }], issued: { "date-parts": [[2025, 3]] } }))).toBe("Lin · 2025");
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "Lin" }, { literal: "IAEA" }] }))).toBe("Lin、IAEA");
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "A" }, { family: "B" }, { family: "C" }] }))).toBe("A 等");
    expect(paperByline(paper({ type: "article", title: "T", author: "not a list", issued: "2025" }))).toBe("");
  });
});

describe("annotation quotes", () => {
  it("uses the quoted text, then the comment, then the page", () => {
    expect(annotationText(annotation({ quote: { exact: " the twin tracks the core ", prefix: "", suffix: "" } }))).toBe("the twin tracks the core");
    expect(annotationText(annotation({ comment: "看這段" }))).toBe("看這段");
    expect(annotationText(annotation({}))).toBe("第 3 頁的標註");
    expect(pageLabel(0)).toBe("第 1 頁");
  });

  it("builds a quote block that keeps the annotation id and page", () => {
    expect(annotationQuoteContent(annotation({ quote: { exact: "quoted", prefix: "", suffix: "" } }))).toEqual({
      type: "annotationQuote",
      attrs: { annotationId: "a-1", page: 2 },
      content: [{ type: "text", text: "quoted" }],
    });
  });
});
