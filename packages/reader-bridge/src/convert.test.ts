import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseReaderAnnotations } from "./annotation";
import { changeBetween, inkBounds, movedOnPage, normalizeColor, readerToDraft, sortIndexFor, storedToReader, type StoredAnnotation } from "./convert";

const savedByReader = {
  type: "highlight",
  color: "#FFD400",
  sortIndex: "00000|000557|00336",
  pageLabel: "1",
  position: { pageIndex: 0, rects: [[54, 445.608, 91.129, 455.46]] },
  text: "People and agents read",
  comment: "",
  tags: [],
  id: "99K3EGLA",
  dateCreated: "2026-12-13T07:24:03.465Z",
  dateModified: "2026-12-13T07:24:03.465Z",
  authorName: "Kowhai",
};

const reader = (fields: Record<string, unknown> = {}) => {
  const [annotation] = parseReaderAnnotations([{ ...savedByReader, ...fields }]);
  if (annotation === undefined) {
    throw new Error("no annotation");
  }
  return annotation;
};

const stored: StoredAnnotation = {
  id: "a1",
  kind: "highlight",
  page: 2,
  rects: [[54, 445.608, 91.129, 455.46]],
  quote: { exact: "People and agents read", prefix: "library. ", suffix: " papers" },
  color: "#ffd400",
  comment: "check this",
  authorId: "m1",
  createdAt: "2026-12-13T07:00:00.000Z",
  updatedAt: "2026-12-13T07:05:00.000Z",
};

describe("readerToDraft", () => {
  it("turns a reader highlight into a draft with page, rectangles, colour and quote", () => {
    const result = readerToDraft(reader(), "Kowhai library. People and agents read papers");
    expect(result).toEqual({
      ok: true,
      draft: {
        kind: "highlight",
        page: 0,
        rects: [[54, 445.608, 91.129, 455.46]],
        quote: { exact: "People and agents read", prefix: "Kowhai library. ", suffix: " papers" },
        color: "#ffd400",
        comment: "",
      },
    });
  });

  it("keeps no quote for a note", () => {
    const result = readerToDraft(reader({ type: "note", text: undefined, comment: "a sticky note" }), undefined);
    expect(result.ok && result.draft.quote).toBe(undefined);
    expect(result.ok && result.draft.comment).toBe("a sticky note");
  });

  it("keeps a text box with its words, font size and rotation, and no quote", () => {
    const result = readerToDraft(reader({ type: "text", text: undefined, comment: "Check this", position: { pageIndex: 1, fontSize: 18, rotation: 90, rects: [[10, 20, 110, 40]] } }), "page text");
    expect(result).toEqual({ ok: true, draft: { kind: "text", page: 1, rects: [[10, 20, 110, 40]], fontSize: 18, rotation: 90, color: "#ffd400", comment: "Check this" } });
  });

  it("leaves out a text box rotation of zero", () => {
    const result = readerToDraft(reader({ type: "text", position: { pageIndex: 0, fontSize: 14, rotation: 0, rects: [[1, 2, 3, 4]] } }), undefined);
    expect(result.ok && "rotation" in result.draft).toBe(false);
  });

  it("keeps an image area as its rectangle", () => {
    const result = readerToDraft(reader({ type: "image", text: undefined, position: { pageIndex: 3, rects: [[50, 60, 250, 260]] } }), "page text");
    expect(result).toEqual({ ok: true, draft: { kind: "image", page: 3, rects: [[50, 60, 250, 260]], color: "#ffd400", comment: "" } });
  });

  it("keeps ink strokes with their width and a bounding box", () => {
    const result = readerToDraft(reader({ type: "ink", text: undefined, position: { pageIndex: 0, width: 2, paths: [[10, 20, 30, 40], [5, 50, 6, 51]] } }), undefined);
    expect(result).toEqual({
      ok: true,
      draft: { kind: "ink", page: 0, rects: [[4, 19, 31, 52]], ink: { width: 2, paths: [[10, 20, 30, 40], [5, 50, 6, 51]] }, color: "#ffd400", comment: "" },
    });
  });

  it("refuses ink without readable strokes", () => {
    for (const position of [{ pageIndex: 0, width: 2, paths: [] }, { pageIndex: 0, width: 2, paths: [[1, 2, 3]] }, { pageIndex: 0, paths: [[1, 2]] }]) {
      expect(readerToDraft(reader({ type: "ink", position }), undefined)).toMatchObject({ ok: false, reason: "no-position" });
    }
  });

  it("refuses an annotation without rectangles or with an unreadable colour", () => {
    expect(readerToDraft(reader({ position: { pageIndex: 0, paths: [] } }), undefined)).toMatchObject({ ok: false, reason: "no-position" });
    expect(readerToDraft(reader({ color: "yellow" }), undefined)).toMatchObject({ ok: false, reason: "bad-color" });
  });
});

describe("normalizeColor", () => {
  it("lowercases and expands short hex colours", () => {
    expect(normalizeColor("#ABC")).toBe("#aabbcc");
    expect(normalizeColor(" #A1B2C3 ")).toBe("#a1b2c3");
    expect(normalizeColor("red")).toBeUndefined();
  });
});

describe("storedToReader", () => {
  it("gives the reader back what it needs to draw a stored annotation", () => {
    expect(storedToReader(stored, "Ezard")).toEqual({
      id: "a1",
      type: "highlight",
      color: "#ffd400",
      sortIndex: "00002|000000|99544",
      pageLabel: "3",
      position: { pageIndex: 2, rects: [[54, 445.608, 91.129, 455.46]] },
      text: "People and agents read",
      comment: "check this",
      tags: [],
      dateCreated: "2026-12-13T07:00:00.000Z",
      dateModified: "2026-12-13T07:05:00.000Z",
      authorName: "Ezard",
    });
  });

  it("gives the reader ink strokes without rectangles, and a text box its font size", () => {
    const ink = { width: 2, paths: [[1, 2, 3, 4]] };
    expect(storedToReader({ ...stored, kind: "ink", quote: undefined, rects: [[0, 1, 4, 5]], ink }, "Ezard").position).toEqual({ pageIndex: 2, width: 2, paths: [[1, 2, 3, 4]] });
    expect(storedToReader({ ...stored, kind: "text", quote: undefined, fontSize: 18 }, "Ezard").position).toEqual({ pageIndex: 2, rects: stored.rects, fontSize: 18, rotation: 0 });
  });

  it("is read back by the reader schema and turns into the same draft", () => {
    const rect = fc.tuple(fc.double({ min: 0, max: 2000, noNaN: true }), fc.double({ min: 0, max: 2000, noNaN: true }), fc.double({ min: 0, max: 2000, noNaN: true }), fc.double({ min: 0, max: 2000, noNaN: true }));
    fc.assert(
      fc.property(fc.constantFrom("highlight", "underline", "note", "text", "image", "ink"), fc.nat(500), fc.array(rect, { minLength: 1, maxLength: 4 }), fc.string(), (kind, page, rects, comment) => {
        const { quote, ...base } = stored;
        const strokes = { width: 2, paths: rects.map((each) => [...each]) };
        const input: StoredAnnotation =
          kind === "highlight" || kind === "underline"
            ? { ...base, quote, kind, page, rects, comment }
            : kind === "ink"
              ? { ...base, kind, page, rects: [inkBounds(strokes)], ink: strokes, comment }
              : kind === "text"
                ? { ...base, kind, page, rects, fontSize: 12, rotation: 180, comment }
                : { ...base, kind, page, rects, comment };
        const [back] = parseReaderAnnotations([storedToReader(input, "Ezard")]);
        if (back === undefined) {
          return false;
        }
        const draft = readerToDraft(back, undefined);
        return draft.ok && !movedOnPage(input, draft.draft) && Object.keys(changeBetween(input, draft.draft)).length === 0;
      }),
    );
  });
});

describe("sortIndexFor", () => {
  it("orders by page, then from the top of the page down", () => {
    const high = sortIndexFor(0, [[0, 700, 10, 710]]);
    const low = sortIndexFor(0, [[0, 100, 10, 110]]);
    const next = sortIndexFor(1, [[0, 700, 10, 710]]);
    expect([next, low, high].sort()).toEqual([high, low, next]);
  });
});

describe("movedOnPage and changeBetween", () => {
  it("sees a colour or comment change as a change, not a move", () => {
    const draft = { ...stored, color: "#2ea8e5", comment: "new" };
    expect(movedOnPage(stored, draft)).toBe(false);
    expect(changeBetween(stored, draft)).toEqual({ color: "#2ea8e5", comment: "new" });
  });

  it("sees new rectangles or a new page as a move", () => {
    expect(movedOnPage(stored, { ...stored, page: 3 })).toBe(true);
    expect(movedOnPage(stored, { ...stored, rects: [[1, 2, 3, 4]] })).toBe(true);
  });

  it("sees changed strokes, font size or rotation as a move", () => {
    const ink = { ...stored, kind: "ink" as const, ink: { width: 2, paths: [[1, 2, 3, 4]] } };
    expect(movedOnPage(ink, { ...ink, ink: { width: 2, paths: [[1, 2, 3, 5]] } })).toBe(true);
    expect(movedOnPage(ink, { ...ink, ink: { width: 3, paths: [[1, 2, 3, 4]] } })).toBe(true);
    expect(movedOnPage(ink, { ...ink, ink: { width: 2, paths: [[1, 2, 3, 4]] } })).toBe(false);
    const text = { ...stored, kind: "text" as const, fontSize: 14 };
    expect(movedOnPage(text, { ...text, fontSize: 18 })).toBe(true);
    expect(movedOnPage(text, { ...text, rotation: 90 })).toBe(true);
    expect(movedOnPage(text, { ...text, fontSize: 14, comment: "new words" })).toBe(false);
  });
});
