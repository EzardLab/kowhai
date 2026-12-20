import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addMember, addPaper, editPaperDetails, getPaper, paperDetailEdits, resetPaperDetails } from "./index";
import { openLibrary, type Library } from "./store";
import type { PaperDetail } from "./detail-edits";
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
  DOI: "10.1000/OLD",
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

describe("going back to a paper's imported details", () => {
  it("drops the named edits so the imported values show again, and keeps the others", () => {
    const { library, by, paper } = seeded();
    value(editPaperDetails(library, by, paper, { title: "New title", venue: "Wind Energy", doi: "10.5555/new", year: 2024 }));
    const reset = value(resetPaperDetails(library, paper, ["title", "venue", "doi"]));
    expect(reset.csl).toEqual({ ...imported, issued: { "date-parts": [[2024]] } });
    expect(reset.doi).toBe("10.1000/old");
    expect(getPaper(library, paper)).toEqual(reset);
    expect(Object.keys(paperDetailEdits(library, paper))).toEqual(["year"]);
  });

  it("writes nothing when the named details were never edited", () => {
    const { library, by, paper } = seeded();
    value(editPaperDetails(library, by, paper, { year: 2024 }));
    const before = Y.encodeStateVector(library.doc);
    expect(value(resetPaperDetails(library, paper, ["title", "abstract"])).csl["title"]).toBe("Old title");
    expect(value(resetPaperDetails(library, paper, [])).csl["issued"]).toEqual({ "date-parts": [[2024]] });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("also drops an edit another build stored in a shape this one cannot read", () => {
    const { library, paper } = seeded();
    const stored = library.doc.getMap("papers").get(paper);
    if (!(stored instanceof Y.Map)) {
      throw new Error("The paper is not stored as a map");
    }
    stored.set("detail:title", { value: 42, by: "x", at: "t" });
    value(resetPaperDetails(library, paper, ["title"]));
    expect(stored.has("detail:title")).toBe(false);
  });

  it("refuses an unknown detail or paper and writes nothing", () => {
    const { library, paper } = seeded();
    const before = Y.encodeStateVector(library.doc);
    const unknown: unknown = ["keyword"];
    const details: PaperDetail[] = [];
    if (Array.isArray(unknown)) {
      details.push(...unknown.filter((each): each is PaperDetail => typeof each === "string"));
    }
    expect(resetPaperDetails(library, paper, details)).toMatchObject({ ok: false, error: "invalid-input" });
    expect(resetPaperDetails(library, "missing", ["title"])).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("keeps an edit another device made at the same time as the reset", () => {
    const { library, by, paper } = seeded();
    value(editPaperDetails(library, by, paper, { title: "First edit" }));
    const device = testLibrary("b");
    copyTo(library, device);
    value(resetPaperDetails(library, paper, ["title"]));
    value(editPaperDetails(device, by, paper, { title: "Second edit" }));
    copyTo(library, device);
    copyTo(device, library);
    expect(getPaper(library, paper)?.csl["title"]).toBe("Second edit");
    expect(getPaper(device, paper)?.csl["title"]).toBe("Second edit");
  });
});
