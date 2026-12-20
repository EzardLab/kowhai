import { describe, expect, it } from "vitest";
import { boundedMetadata, hasPdfHeader, maxPageCharacters, maxPdfBytes, maxTextCharacters, screenPdfBytes, tooMuchText } from "./pdf-worker-protocol";

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

describe("hasPdfHeader", () => {
  it("accepts bytes that start with %PDF", () => {
    expect(hasPdfHeader(text("%PDF-1.7\n"))).toBe(true);
  });

  it("accepts a header a little way into the file, as PDF readers do", () => {
    expect(hasPdfHeader(text(`${" ".repeat(500)}%PDF-1.4`))).toBe(true);
  });

  it("refuses a header past the first kilobyte", () => {
    expect(hasPdfHeader(text(`${" ".repeat(1024)}%PDF-1.4`))).toBe(false);
  });

  it("refuses other files", () => {
    expect(hasPdfHeader(text("<!doctype html>"))).toBe(false);
    expect(hasPdfHeader(text("%PD"))).toBe(false);
    expect(hasPdfHeader(new Uint8Array())).toBe(false);
  });
});

describe("screenPdfBytes", () => {
  it("lets a small PDF through", () => {
    expect(screenPdfBytes(text("%PDF-1.7"))).toBeUndefined();
  });

  it("refuses a file over the limit before looking at it", () => {
    expect(screenPdfBytes(text("%PDF-1.7 long"), 8)).toEqual({ kind: "too-large", bytes: 13, limit: 8 });
  });

  it("refuses a file that is not a PDF", () => {
    expect(screenPdfBytes(text("PK zip"))).toEqual({ kind: "not-a-pdf" });
  });

  it("uses a 200 MB limit by default", () => {
    expect(maxPdfBytes).toBe(200 * 1024 * 1024);
  });
});

describe("tooMuchText", () => {
  it("lets ordinary page texts through", () => {
    expect(tooMuchText(["a page", "another page"])).toBeUndefined();
  });

  it("refuses one page over the page limit", () => {
    expect(tooMuchText(["ok", "x".repeat(maxPageCharacters + 1)])).toEqual({ kind: "too-much-text", characters: maxPageCharacters + 1, limit: maxPageCharacters });
  });

  it("caps the text at 1 million characters a page and 50 million in all", () => {
    expect(maxPageCharacters).toBe(1_000_000);
    expect(maxTextCharacters).toBe(50_000_000);
  });
});

describe("boundedMetadata", () => {
  it("keeps at most four texts of each kind, each at most 1000 characters", () => {
    const many = ["a", "b", "c", "d", "e"];
    expect(boundedMetadata({ titles: many, makers: ["x".repeat(1500)] })).toEqual({ titles: ["a", "b", "c", "d"], makers: ["x".repeat(1000)] });
  });
});
