import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addMember, addPaper, editPaperDetails, getPaper, listPapers, paperDetailEdits, removePaper, restoreLibrary, setPaperFile } from "./index";
import { openLibrary, type Library } from "./store";
import type { PaperDetailsEdit } from "./paper-details";
import type { Result } from "./types";

function testLibrary(prefix = "a"): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

const imported = {
  type: "article-journal",
  title: "Old title",
  author: [{ family: "Smith", given: "Ann" }],
  issued: { "date-parts": [[2019, 4]] },
  "container-title": "Journal of Old Things",
  "container-title-short": "J. Old",
  abstract: "Old abstract.",
  DOI: "10.1000/OLD",
  keyword: "wind, gas",
};

function seeded(): { library: Library; by: string; paper: string } {
  const library = testLibrary();
  const by = value(addMember(library, { name: "Ezard", color: "#F2B705" })).id;
  const paper = value(addPaper(library, by, { csl: imported, doi: "10.1000/old" })).id;
  return { library, by, paper };
}

function copyTo(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc));
}

describe("editing a paper's details", () => {
  it("changes title, authors, year, venue, DOI and abstract and keeps the other CSL fields", () => {
    const { library, by, paper } = seeded();
    const edited = value(
      editPaperDetails(library, by, paper, {
        title: "  New title ",
        authors: [{ family: "Lee", given: "Bo" }, { literal: "Huldra Team" }],
        year: 2024,
        venue: "Wind Energy",
        doi: "10.5555/New.One",
        abstract: "New abstract.",
      }),
    );
    expect(edited.csl).toEqual({
      type: "article-journal",
      title: "New title",
      author: [{ family: "Lee", given: "Bo" }, { literal: "Huldra Team" }],
      issued: { "date-parts": [[2024]] },
      "container-title": "Wind Energy",
      abstract: "New abstract.",
      DOI: "10.5555/New.One",
      keyword: "wind, gas",
    });
    expect(edited.doi).toBe("10.5555/new.one");
    expect(getPaper(library, paper)).toEqual(edited);
    expect(listPapers(library)).toEqual([edited]);
  });

  it("clears a detail with null or an empty text, and leaves details it was not given alone", () => {
    const { library, by, paper } = seeded();
    const edited = value(editPaperDetails(library, by, paper, { year: null, venue: "  ", doi: null, abstract: "" }));
    expect(edited.csl).toEqual({ type: "article-journal", title: "Old title", author: [{ family: "Smith", given: "Ann" }], keyword: "wind, gas" });
    expect(edited.doi).toBeUndefined();
  });

  it("drops an empty given name and an empty author list", () => {
    const { library, by, paper } = seeded();
    const one = value(editPaperDetails(library, by, paper, { authors: [{ family: "Lee", given: " " }] }));
    expect(one.csl["author"]).toEqual([{ family: "Lee" }]);
    const none = value(editPaperDetails(library, by, paper, { authors: [] }));
    expect(none.csl["author"]).toBeUndefined();
  });

  it("records who changed each detail and when", () => {
    const { library, by, paper } = seeded();
    expect(paperDetailEdits(library, paper)).toEqual({});
    value(editPaperDetails(library, by, paper, { title: "New title", year: 2024 }));
    const edits = paperDetailEdits(library, paper);
    expect(Object.keys(edits).sort()).toEqual(["title", "year"]);
    expect(edits.title?.by).toBe(by);
    expect(edits.title?.at).toBe(edits.year?.at);
  });

  it("refuses bad input, an unknown member or paper, and then writes nothing", () => {
    const { library, by, paper } = seeded();
    const before = Y.encodeStateVector(library.doc);
    const refused: PaperDetailsEdit[] = [
      { title: "   " },
      { year: 2024.5 },
      { year: 0 },
      { doi: "not a doi" },
      { authors: [{ family: "" }] },
      { authors: [{ literal: "x".repeat(201) }] },
      { title: "x".repeat(1001) },
    ];
    for (const bad of refused) {
      expect(editPaperDetails(library, by, paper, bad)).toMatchObject({ ok: false, error: "invalid-input" });
    }
    expect(editPaperDetails(library, "nobody", paper, { title: "New" })).toMatchObject({ ok: false, error: "member-not-found" });
    expect(editPaperDetails(library, by, "missing", { title: "New" })).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("writes nothing when the details are already what was asked", () => {
    const { library, by, paper } = seeded();
    const stored = getPaper(library, paper);
    const before = Y.encodeStateVector(library.doc);
    expect(value(editPaperDetails(library, by, paper, { title: "Old title", year: 2019, venue: "Journal of Old Things", doi: "10.1000/old", abstract: "Old abstract." }))).toEqual(stored);
    expect(value(editPaperDetails(library, by, paper, {}))).toEqual(stored);
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
    expect(paperDetailEdits(library, paper)).toEqual({});
  });

  it("skips a stored edit another build wrote in a shape it cannot read", () => {
    const { library, paper } = seeded();
    const stored = library.doc.getMap("papers").get(paper);
    if (!(stored instanceof Y.Map)) {
      throw new Error("The paper is not stored as a map");
    }
    stored.set("detail:title", { value: 42, by: "x", at: "t" });
    stored.set("detail:year", "soon");
    expect(getPaper(library, paper)?.csl["title"]).toBe("Old title");
    expect(paperDetailEdits(library, paper)).toEqual({});
  });

  it("keeps both changes when two devices edit different details at once", () => {
    const { library, by, paper } = seeded();
    const device = testLibrary("b");
    copyTo(library, device);
    value(editPaperDetails(library, by, paper, { title: "Title from A" }));
    value(editPaperDetails(device, by, paper, { year: 2025, abstract: "Abstract from B" }));
    value(setPaperFile(device, paper, { pageCount: 9 }));
    copyTo(library, device);
    copyTo(device, library);
    for (const each of [library, device]) {
      const read = getPaper(each, paper);
      expect(read?.csl["title"]).toBe("Title from A");
      expect(read?.csl["issued"]).toEqual({ "date-parts": [[2025]] });
      expect(read?.csl["abstract"]).toBe("Abstract from B");
      expect(read?.pageCount).toBe(9);
    }
  });

  it("ends with one of the two values, the same on both devices, when both edit the same detail", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 20 }), fc.string({ minLength: 1, maxLength: 20 }), (left, right) => {
        fc.pre(left.trim().length > 0 && right.trim().length > 0);
        const { library, by, paper } = seeded();
        const device = testLibrary("b");
        copyTo(library, device);
        value(editPaperDetails(library, by, paper, { title: left }));
        value(editPaperDetails(device, by, paper, { title: right }));
        copyTo(library, device);
        copyTo(device, library);
        const title = getPaper(library, paper)?.csl["title"];
        expect(getPaper(device, paper)?.csl["title"]).toBe(title);
        expect([left.trim(), right.trim()]).toContain(title);
      }),
      { numRuns: 100 },
    );
  });

  it("goes with a removed paper and comes back with a restored version", () => {
    const { library, by, paper } = seeded();
    value(editPaperDetails(library, by, paper, { title: "Saved title" }));
    const version = testLibrary("v");
    copyTo(library, version);
    value(editPaperDetails(library, by, paper, { title: "Later title" }));
    value(restoreLibrary(library, version));
    expect(getPaper(library, paper)?.csl["title"]).toBe("Saved title");
    value(removePaper(library, paper));
    expect(getPaper(library, paper)).toBeUndefined();
  });
});
