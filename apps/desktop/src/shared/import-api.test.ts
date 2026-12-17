import { describe, expect, it } from "vitest";
import { isImportReport, parseExportFileInput } from "./import-api";

describe("isImportReport", () => {
  it("accepts a report", () => {
    expect(isImportReport({ added: ["Deep learning"], repeated: [], problems: [{ where: "a.bib", message: "bad" }] })).toBe(true);
    expect(isImportReport({ added: [], repeated: [], problems: [] })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isImportReport(null)).toBe(false);
    expect(isImportReport({ added: [1], repeated: [], problems: [] })).toBe(false);
    expect(isImportReport({ added: [], repeated: [], problems: [{ where: "a" }] })).toBe(false);
    expect(isImportReport({ added: [], problems: [] })).toBe(false);
  });
});

describe("parseExportFileInput", () => {
  it("keeps the file name and text", () => {
    expect(parseExportFileInput({ fileName: "a.bib", text: "@article{}" })).toEqual({ fileName: "a.bib", text: "@article{}" });
  });

  it("refuses anything else", () => {
    expect(parseExportFileInput("a.bib")).toBeUndefined();
    expect(parseExportFileInput({ fileName: "a.bib" })).toBeUndefined();
    expect(parseExportFileInput({ fileName: 1, text: "" })).toBeUndefined();
  });
});
