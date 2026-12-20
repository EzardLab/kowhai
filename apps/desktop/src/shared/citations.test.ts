import { describe, expect, it } from "vitest";
import { isCopyOutcome, isNoteExportOutcome, parseCopyCitation, parseItemId } from "./citations";

describe("citation requests", () => {
  it("reads a paper id and a known style", () => {
    expect(parseCopyCitation({ paperId: "p1", style: "apa" })).toEqual({ paperId: "p1", style: "apa" });
    expect(parseCopyCitation({ paperId: "p1", style: "bibtex" })).toEqual({ paperId: "p1", style: "bibtex" });
  });

  it("refuses an unknown style or an empty paper id", () => {
    expect(parseCopyCitation({ paperId: "p1", style: "mla" })).toBeUndefined();
    expect(parseCopyCitation({ paperId: "", style: "apa" })).toBeUndefined();
    expect(parseCopyCitation("p1")).toBeUndefined();
  });

  it("reads an id only when it is a non-empty string", () => {
    expect(parseItemId("a1")).toBe("a1");
    expect(parseItemId("")).toBeUndefined();
    expect(parseItemId(3)).toBeUndefined();
  });
});

describe("citation answers", () => {
  it("knows a copied text and a failure", () => {
    expect(isCopyOutcome({ ok: true, text: "Vaswani (2017)" })).toBe(true);
    expect(isCopyOutcome({ ok: false, message: "找不到這篇論文" })).toBe(true);
    expect(isCopyOutcome({ ok: true })).toBe(false);
    expect(isCopyOutcome(null)).toBe(false);
  });

  it("knows a saved, a cancelled and a failed note export", () => {
    expect(isNoteExportOutcome({ state: "saved", path: "/tmp/note.md" })).toBe(true);
    expect(isNoteExportOutcome({ state: "cancelled" })).toBe(true);
    expect(isNoteExportOutcome({ state: "failed", message: "disk full" })).toBe(true);
    expect(isNoteExportOutcome({ state: "saved" })).toBe(false);
    expect(isNoteExportOutcome({ state: "other" })).toBe(false);
  });
});
