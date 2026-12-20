import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { countPdfPages, extractPageTexts, extractPdfPages, extractPdfPagesAndMetadata, joinPieces, pdfDocumentOptions, PdfPagesFailure, type TextPiece } from "./pdf-pages";
import { checkQuote } from "./quote-check";
import { tinyPdf } from "./testing/tiny-pdf";

function piece(text: string, x: number, y: number, endsLine = false): TextPiece {
  return { text, endsLine, x, y, width: text.length * 6, height: 12 };
}

describe("extractPdfPages", () => {
  it("returns the text of each page in order", async () => {
    const bytes = tinyPdf([
      [
        { text: "A Reduced-Order Twin", x: 72, y: 720 },
        { text: "The twin reproduced the outlet tempera-", x: 72, y: 690 },
        { text: "ture within 0.4 K.", x: 72, y: 676 },
      ],
      [],
      [{ text: "Page three (with parentheses).", x: 72, y: 720 }],
    ]);
    const result = await extractPdfPages(bytes);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.pages).toHaveLength(3);
    expect(result.pages[0]).toContain("A Reduced-Order Twin");
    expect(result.pages[0]?.indexOf("tempera-")).toBeLessThan(result.pages[0]?.indexOf("ture within") ?? 0);
    expect(result.pages[1]?.trim()).toBe("");
    expect(result.pages[2]).toContain("Page three (with parentheses).");
    expect(checkQuote("the outlet temperature within 0.4 K", 1, result.pages)).toMatchObject({ kind: "matched", page: 1 });
  });

  it("refuses bytes that are not a PDF", async () => {
    const result = await extractPdfPages(new TextEncoder().encode("not a pdf at all"));
    expect(result).toMatchObject({ ok: false, error: { kind: "unreadable" } });
  });

  it("refuses a PDF with more pages than the limit", async () => {
    const bytes = tinyPdf([[{ text: "one", x: 72, y: 720 }], [{ text: "two", x: 72, y: 720 }]]);
    expect(await extractPdfPages(bytes, 1)).toEqual({ ok: false, error: { kind: "too-many-pages", pages: 2, limit: 1 } });
  });

  it("leaves the bytes it was given untouched", async () => {
    const bytes = tinyPdf([[{ text: "kept", x: 72, y: 720 }]]);
    const copy = bytes.slice();
    await extractPdfPages(bytes);
    expect(bytes).toEqual(copy);
  });
});

describe("extractPageTexts", () => {
  it("returns the page texts", async () => {
    const pages = await extractPageTexts(tinyPdf([[{ text: "only page", x: 72, y: 720 }]]));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("only page");
  });

  it("throws a failure that carries the reason", async () => {
    const thrown = await extractPageTexts(new TextEncoder().encode("nope")).catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(PdfPagesFailure);
    expect(thrown).toMatchObject({ reason: { kind: "unreadable" } });
  });
});

describe("joinPieces", () => {
  it("puts a space between words that sit apart on one line", () => {
    expect(joinPieces([piece("left", 0, 100), piece("right", 40, 100)])).toBe("left right");
  });

  it("does not add a space between pieces that touch", () => {
    expect(joinPieces([piece("ab", 0, 100), piece("cd", 12, 100)])).toBe("abcd");
  });

  it("starts a new line when the next piece sits lower", () => {
    expect(joinPieces([piece("first", 0, 100), piece("second", 0, 80)])).toBe("first\nsecond");
  });

  it("keeps the line ends the PDF reports", () => {
    expect(joinPieces([piece("one", 0, 100, true), piece("two", 0, 80, true)])).toBe("one\ntwo\n");
  });

  it("adds nothing when a piece already starts or ends with a space", () => {
    expect(joinPieces([piece("a ", 0, 100), piece("b", 50, 100), piece(" c", 100, 100)])).toBe("a b c");
  });
});

describe("countPdfPages", () => {
  it("counts the pages without a page limit", async () => {
    const bytes = tinyPdf([[{ text: "one", x: 72, y: 720 }], [], [{ text: "three", x: 72, y: 720 }]]);
    expect(await countPdfPages(bytes)).toEqual({ ok: true, pages: 3 });
  });

  it("refuses bytes that are not a PDF", async () => {
    expect(await countPdfPages(new TextEncoder().encode("not a pdf at all"))).toMatchObject({ ok: false });
  });
});

describe("extractPdfPagesAndMetadata", () => {
  const page = [{ text: "body", x: 72, y: 720 }];

  async function metadataOf(bytes: Uint8Array) {
    const result = await extractPdfPagesAndMetadata(bytes);
    return result.ok ? { ok: true, metadata: result.metadata } : result;
  }

  it("reads the page text and the metadata from one parse", async () => {
    const result = await extractPdfPagesAndMetadata(tinyPdf([page], { title: "Reduced-order models" }));
    expect(result).toMatchObject({ ok: true, metadata: { titles: ["Reduced-order models"] } });
    expect(result.ok && result.pages[0]).toContain("body");
  });

  it("refuses a PDF over the page limit", async () => {
    expect(await extractPdfPagesAndMetadata(tinyPdf([page, page]), 1)).toEqual({ ok: false, error: { kind: "too-many-pages", pages: 2, limit: 1 } });
  });

  it("reads the title and the programs that made the PDF from its Info dictionary", async () => {
    const bytes = tinyPdf([page], { title: "Reduced-order models of reactor cooling", producer: "pdfTeX-1.40.25", creator: "LaTeX with hyperref" });
    expect(await metadataOf(bytes)).toEqual({
      ok: true,
      metadata: { titles: ["Reduced-order models of reactor cooling"], makers: ["pdfTeX-1.40.25", "LaTeX with hyperref"] },
    });
  });

  it("puts the XMP dc:title before the Info title", async () => {
    const bytes = tinyPdf([page], { title: "Info title", xmpTitle: "XMP title & more" });
    expect(await metadataOf(bytes)).toEqual({ ok: true, metadata: { titles: ["XMP title & more", "Info title"], makers: [] } });
  });

  it("finds no titles in a PDF without metadata", async () => {
    expect(await metadataOf(tinyPdf([page]))).toEqual({ ok: true, metadata: { titles: [], makers: [] } });
  });

  it("leaves out empty fields", async () => {
    const bytes = tinyPdf([page], { title: "   ", producer: "" });
    expect(await metadataOf(bytes)).toEqual({ ok: true, metadata: { titles: [], makers: [] } });
  });

  it("refuses bytes that are not a PDF", async () => {
    expect(await metadataOf(new TextEncoder().encode("not a pdf at all"))).toMatchObject({ ok: false, error: { kind: "unreadable" } });
  });
});

describe("pdfDocumentOptions", () => {
  it("turns off every pdf.js feature that loads fonts, forms, code or files from outside the PDF", () => {
    const options = pdfDocumentOptions(new Uint8Array([1, 2, 3]));
    expect(options).toMatchObject({
      disableFontFace: true,
      useSystemFonts: false,
      enableXfa: false,
      useWorkerFetch: false,
      useWasm: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
    });
    expect(options.url).toBeUndefined();
    expect(options.standardFontDataUrl).toBeUndefined();
    expect(options.cMapUrl).toBeUndefined();
    expect(options.wasmUrl).toBeUndefined();
  });

  it("hands pdf.js a copy of the bytes", () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const { data } = pdfDocumentOptions(bytes);
    expect(data).toEqual(bytes);
    expect(data).not.toBe(bytes);
  });
});

describe("the pdf.js build", () => {
  const buildFolder = join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "legacy", "build");
  const builds = ["pdf.mjs", "pdf.worker.mjs"];

  it.each(builds)("%s compiles no code at run time, so it needs no isEvalSupported option", async (file) => {
    const source = await readFile(join(buildFolder, file), "utf8");
    expect(source).not.toMatch(/\bnew Function\s*\(/u);
    expect(source).not.toMatch(/(^|[^.\w])eval\s*\(/mu);
    expect(source).not.toContain("isEvalSupported");
  });
});
