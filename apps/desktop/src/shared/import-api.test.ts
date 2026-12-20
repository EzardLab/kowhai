import { describe, expect, it } from "vitest";
import { isImportReport, parseExportFileInput, parsePdfInput } from "./import-api";

describe("isImportReport", () => {
  it("accepts a report", () => {
    expect(isImportReport({ added: ["Deep learning"], repeated: [], problems: [{ where: "a.bib", message: "bad" }] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [], folders: ["Thermal hydraulics（1 篇）"] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [], pdfs: { added: 3, missing: 1 } })).toBe(true);
    expect(isImportReport({ added: ["sample-paper"], repeated: [], problems: [], paperIds: ["p1"], fromFileName: true })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isImportReport(null)).toBe(false);
    expect(isImportReport({ added: [1], repeated: [], problems: [] })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [{ where: "a" }] })).toBe(false);
    expect(isImportReport({ added: [], problems: [] })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], folders: [3] })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], pdfs: { added: -1, missing: 0 } })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], pdfs: { added: 1 } })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], paperIds: [7] })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], fromFileName: "yes" })).toBe(false);
  });
});

describe("parseExportFileInput", () => {
  it("keeps the file name and text", () => {
    expect(parseExportFileInput({ fileName: "a.bib", text: "@article{}" })).toEqual({ fileName: "a.bib", text: "@article{}" });
  });

  it("keeps the path the file was picked from", () => {
    expect(parseExportFileInput({ fileName: "a.rdf", text: "<rdf/>", path: "/tmp/a.rdf" })).toEqual({ fileName: "a.rdf", text: "<rdf/>", path: "/tmp/a.rdf" });
  });

  it("refuses anything else", () => {
    expect(parseExportFileInput("a.bib")).toBeUndefined();
    expect(parseExportFileInput({ fileName: "a.bib" })).toBeUndefined();
    expect(parseExportFileInput({ fileName: 1, text: "" })).toBeUndefined();
    expect(parseExportFileInput({ fileName: "a.rdf", text: "", path: 3 })).toBeUndefined();
  });
});

describe("parsePdfInput", () => {
  it("keeps the file name and bytes", () => {
    const bytes = new Uint8Array([37, 80, 68, 70]);
    expect(parsePdfInput({ fileName: "paper.pdf", bytes })).toEqual({ fileName: "paper.pdf", bytes });
  });

  it("keeps the wish to name a PDF after its file when nothing is found", () => {
    const bytes = new Uint8Array([37, 80, 68, 70]);
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, orFileName: true })).toEqual({ fileName: "paper.pdf", bytes, orFileName: true });
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, orFileName: false })).toEqual({ fileName: "paper.pdf", bytes, orFileName: false });
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, orFileName: "yes" })).toBeUndefined();
  });

  it("refuses anything else", () => {
    expect(parsePdfInput("paper.pdf")).toBeUndefined();
    expect(parsePdfInput({ fileName: "paper.pdf", bytes: [37, 80] })).toBeUndefined();
    expect(parsePdfInput({ fileName: 1, bytes: new Uint8Array() })).toBeUndefined();
  });
});
