import { describe, expect, it } from "vitest";
import { isAttachPdfResult, isImportReport, parseAttachPdfInput, parseExportFileInput, parsePdfInput } from "./import-api";

describe("isImportReport", () => {
  it("accepts a report", () => {
    expect(isImportReport({ added: ["Deep learning"], repeated: [], problems: [{ where: "a.bib", message: "bad" }] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [], folders: ["Thermal hydraulics（1 篇）"] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [], pdfs: { added: 3, missing: 1 } })).toBe(true);
    expect(isImportReport({ added: ["sample-paper"], repeated: [], problems: [], paperIds: ["p1"], titleGuessedFrom: "file-name" })).toBe(true);
    expect(isImportReport({ added: ["Kowhai sample paper"], repeated: [], problems: [], paperIds: ["p1"], titleGuessedFrom: "pdf-metadata" })).toBe(true);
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
    expect(isImportReport({ added: [], repeated: [], problems: [], titleGuessedFrom: true })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [], titleGuessedFrom: "filename" })).toBe(false);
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

  it("keeps the batch a dropped PDF belongs to, so one drop is one undo step", () => {
    const bytes = new Uint8Array([37, 80, 68, 70]);
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, orFileName: true, batch: "drop-1" })).toEqual({ fileName: "paper.pdf", bytes, orFileName: true, batch: "drop-1" });
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, batch: "" })).toBeUndefined();
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, batch: 3 })).toBeUndefined();
    expect(parsePdfInput({ fileName: "paper.pdf", bytes, batch: "x".repeat(201) })).toBeUndefined();
  });

  it("refuses anything else", () => {
    expect(parsePdfInput("paper.pdf")).toBeUndefined();
    expect(parsePdfInput({ fileName: "paper.pdf", bytes: [37, 80] })).toBeUndefined();
    expect(parsePdfInput({ fileName: 1, bytes: new Uint8Array() })).toBeUndefined();
  });
});

describe("parseAttachPdfInput", () => {
  it("accepts a paper id with a PDF", () => {
    const bytes = new Uint8Array([37, 80, 68, 70]);
    expect(parseAttachPdfInput({ paperId: "p1", fileName: "paper.pdf", bytes })).toEqual({ paperId: "p1", fileName: "paper.pdf", bytes });
  });

  it("rejects input without a paper id or bytes", () => {
    const bytes = new Uint8Array([37]);
    expect(parseAttachPdfInput({ fileName: "paper.pdf", bytes })).toBeUndefined();
    expect(parseAttachPdfInput({ paperId: "", fileName: "paper.pdf", bytes })).toBeUndefined();
    expect(parseAttachPdfInput({ paperId: "p1", fileName: "paper.pdf", bytes: [37] })).toBeUndefined();
    expect(parseAttachPdfInput(null)).toBeUndefined();
  });
});

describe("isAttachPdfResult", () => {
  it("accepts success and a failure with its message", () => {
    expect(isAttachPdfResult({ ok: true })).toBe(true);
    expect(isAttachPdfResult({ ok: false, message: "no" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isAttachPdfResult({ ok: false })).toBe(false);
    expect(isAttachPdfResult("ok")).toBe(false);
    expect(isAttachPdfResult(null)).toBe(false);
  });
});
