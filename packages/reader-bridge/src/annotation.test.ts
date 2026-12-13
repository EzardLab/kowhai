import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseAnnotationIds, parseReaderAnnotations, readerAnnotationTypes } from "./annotation";

const savedByReader = {
  type: "highlight",
  color: "#ffd400",
  sortIndex: "00000|000557|00336",
  pageLabel: "1",
  position: { pageIndex: 0, rects: [[54, 445.608, 91.129, 455.46]] },
  text: "Abstract",
  comment: "",
  tags: [],
  id: "99K3EGLA",
  dateCreated: "2026-12-13T07:24:03.465Z",
  dateModified: "2026-12-13T07:24:03.465Z",
  authorName: "Kowhai",
  isAuthorNameAuthoritative: true,
};

describe("parseReaderAnnotations", () => {
  it("accepts a highlight exactly as zotero/reader saves it and keeps extra fields", () => {
    const [annotation] = parseReaderAnnotations([savedByReader]);
    expect(annotation?.text).toBe("Abstract");
    expect(annotation?.position.pageIndex).toBe(0);
    expect(annotation?.["isAuthorNameAuthoritative"]).toBe(true);
  });

  it("rejects an annotation without an id", () => {
    expect(() => parseReaderAnnotations([{ ...savedByReader, id: "" }])).toThrow();
  });

  it("rejects an unknown annotation type", () => {
    expect(() => parseReaderAnnotations([{ ...savedByReader, type: "scribble" }])).toThrow();
  });

  it("accepts every annotation type zotero/reader writes", () => {
    fc.assert(
      fc.property(fc.constantFrom(...readerAnnotationTypes), fc.nat(5000), (type, pageIndex) => {
        const [annotation] = parseReaderAnnotations([{ ...savedByReader, type, position: { pageIndex } }]);
        return annotation?.type === type && annotation.position.pageIndex === pageIndex;
      }),
    );
  });

  it("rejects anything that is not a list", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.object()), (value) => {
        expect(() => parseReaderAnnotations(value)).toThrow();
      }),
    );
  });
});

describe("parseAnnotationIds", () => {
  it("accepts a list of ids and rejects empty ones", () => {
    expect(parseAnnotationIds(["A", "B"])).toEqual(["A", "B"]);
    expect(() => parseAnnotationIds([""])).toThrow();
  });
});
