import { describe, expect, it } from "vitest";
import { isPaperDetailsOutcome, isPaperDetailsView, parsePaperDetailsChange, parsePaperId } from "./paper-details-api";

describe("parsePaperDetailsChange", () => {
  it("keeps the details it was given and nothing else", () => {
    expect(
      parsePaperDetailsChange({
        paperId: "p1",
        edit: { title: "New", authors: [{ family: "Lee", given: "Bo" }, { family: "Smith" }, { literal: "Huldra Team" }], year: 2024, venue: null, doi: "10.5555/x", abstract: "" },
      }),
    ).toEqual({
      paperId: "p1",
      edit: { title: "New", authors: [{ family: "Lee", given: "Bo" }, { family: "Smith" }, { literal: "Huldra Team" }], year: 2024, venue: null, doi: "10.5555/x", abstract: "" },
    });
    expect(parsePaperDetailsChange({ paperId: "p1", edit: {} })).toEqual({ paperId: "p1", edit: {} });
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { year: null } })).toEqual({ paperId: "p1", edit: { year: null } });
    expect(parsePaperDetailsChange({ paperId: "p1", edit: {}, reset: ["venue", "title"] })).toEqual({ paperId: "p1", edit: {}, reset: ["venue", "title"] });
  });

  it("refuses shapes main cannot pass on", () => {
    expect(parsePaperDetailsChange(null)).toBeUndefined();
    expect(parsePaperDetailsChange({ edit: {} })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1" })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { keyword: "x" } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { title: null } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { year: "2024" } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { year: 2024.5 } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { authors: [{ given: "Bo" }] } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { authors: [{ literal: "A", family: "B" }] } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { authors: "Lee" } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p".repeat(201), edit: {} })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: { abstract: "x".repeat(20_001) } })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: {}, reset: ["keyword"] })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: {}, reset: "venue" })).toBeUndefined();
    expect(parsePaperDetailsChange({ paperId: "p1", edit: {}, reset: ["venue", "venue", "venue", "venue", "venue", "venue", "venue"] })).toBeUndefined();
  });
});

describe("parsePaperId", () => {
  it("takes a paper id and refuses anything else", () => {
    expect(parsePaperId("p1")).toBe("p1");
    expect(parsePaperId("")).toBeUndefined();
    expect(parsePaperId(3)).toBeUndefined();
  });
});

describe("isPaperDetailsOutcome", () => {
  it("accepts a success or a failure with a message", () => {
    expect(isPaperDetailsOutcome({ ok: true })).toBe(true);
    expect(isPaperDetailsOutcome({ ok: false, message: "找不到這篇論文" })).toBe(true);
    expect(isPaperDetailsOutcome({ ok: false })).toBe(false);
    expect(isPaperDetailsOutcome("ok")).toBe(false);
  });
});

describe("isPaperDetailsView", () => {
  const values = { title: "T", authors: [{ family: "Lee" }], year: 2024, venue: null, doi: null, abstract: null };

  it("accepts the details with who changed which, or null for a missing paper", () => {
    expect(isPaperDetailsView(null)).toBe(true);
    expect(isPaperDetailsView({ values, edits: {} })).toBe(true);
    expect(isPaperDetailsView({ values, edits: { title: { by: "Ezard", at: "2026-12-20T00:00:00.000Z" } } })).toBe(true);
  });

  it("accepts an imported paper of any size, since only edits have limits", () => {
    const huge = {
      title: "T".repeat(30_000),
      authors: [...Array.from({ length: 3000 }, (_, index) => ({ family: `A${String(index)}`, given: "B" })), { literal: "Consortium ".repeat(40) }],
      year: 2024,
      venue: "V".repeat(30_000),
      doi: null,
      abstract: "a".repeat(30_000),
    };
    expect(isPaperDetailsView({ values: huge, edits: { title: { by: "E".repeat(2000), at: "2026-12-20T00:00:00.000Z" } } })).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isPaperDetailsView(undefined)).toBe(false);
    expect(isPaperDetailsView({ values: { ...values, authors: [{ given: "Bo" }] }, edits: {} })).toBe(false);
    expect(isPaperDetailsView({ values: { ...values, authors: [{ literal: "A", family: "B" }] }, edits: {} })).toBe(false);
    expect(isPaperDetailsView({ values: { ...values, year: "2024" }, edits: {} })).toBe(false);
    expect(isPaperDetailsView({ values, edits: { keyword: { by: "Ezard", at: "t" } } })).toBe(false);
    expect(isPaperDetailsView({ values, edits: { title: { by: "Ezard" } } })).toBe(false);
  });
});
