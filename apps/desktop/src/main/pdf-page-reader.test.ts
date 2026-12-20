import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { explainPdfError, pdfImportReader, pdfPageReader, PdfReadFailure } from "./pdf-page-reader";
import { defaultPdfParseLimits, PdfParseClient } from "./pdf-parse-client";
import type { PdfParseError } from "./pdf-worker-protocol";
import { FakeWorkers, inProcessPdfWorker } from "./testing/fake-pdf-worker";

const samplePath = join(import.meta.dirname, "../../e2e/fixtures/sample-paper.pdf");

function reader() {
  return pdfPageReader(new PdfParseClient(new FakeWorkers(inProcessPdfWorker).spawn, defaultPdfParseLimits));
}

describe("readPages", () => {
  it("reads the text of each page", async () => {
    const pages = await reader().readPages(await readFile(samplePath));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("Kowhai sample paper");
  });

  it("throws a plain reason when the bytes are not a PDF", async () => {
    await expect(reader().readPages(new TextEncoder().encode("not a pdf"))).rejects.toThrow(/\S/u);
  });

  it("throws a failure that carries the typed reason", async () => {
    const thrown = await reader()
      .readPages(new TextEncoder().encode("not a pdf"))
      .catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(PdfReadFailure);
    expect(thrown).toMatchObject({ reason: { kind: "not-a-pdf" } });
  });
});

describe("readPageCount", () => {
  it("counts the pages", async () => {
    expect(await reader().readPageCount(await readFile(samplePath))).toBe(1);
  });

  it("throws when the bytes are not a PDF", async () => {
    await expect(reader().readPageCount(new TextEncoder().encode("not a pdf"))).rejects.toThrow(PdfReadFailure);
  });
});

describe("explainPdfError", () => {
  const errors: PdfParseError[] = [
    { kind: "password" },
    { kind: "too-many-pages", pages: 3000, limit: 2000 },
    { kind: "unreadable", message: "Invalid PDF structure." },
    { kind: "not-a-pdf" },
    { kind: "too-large", bytes: 300 * 1024 * 1024, limit: 200 * 1024 * 1024 },
    { kind: "timed-out", seconds: 30 },
    { kind: "out-of-memory", megabytes: 1536 },
    { kind: "crashed", message: "exit code 134" },
    { kind: "too-much-text", characters: 2_000_000, limit: 1_000_000 },
  ];

  it.each(errors)("says why a PDF could not be read: $kind", (error) => {
    expect(explainPdfError(error)).toMatch(/\S/u);
  });

  it("names the sizes in megabytes", () => {
    expect(explainPdfError({ kind: "too-large", bytes: 300 * 1024 * 1024, limit: 200 * 1024 * 1024 })).toContain("200 MB");
  });
});

describe("pdfImportReader", () => {
  function importReader() {
    const workers = new FakeWorkers(inProcessPdfWorker);
    return { workers, reader: pdfImportReader(new PdfParseClient(workers.spawn, defaultPdfParseLimits)) };
  }

  it("reads the pages and the title stored in the PDF with one request to the worker", async () => {
    const { workers, reader: imports } = importReader();
    const bytes = await readFile(samplePath);
    const pages = await imports.readPages(bytes);
    const hints = await imports.readTitleHints(bytes);
    expect(pages[0]).toContain("Kowhai sample paper");
    expect(hints).toEqual({ titles: ["Kowhai sample paper"], makers: ["Kowhai test fixture"] });
    expect(workers.spawned.flatMap((worker) => worker.sent.map((request) => request.task))).toEqual(["metadata"]);
  });

  it("asks the worker for the title when the pages were not read first", async () => {
    const { reader: imports } = importReader();
    expect(await imports.readTitleHints(await readFile(samplePath))).toEqual({ titles: ["Kowhai sample paper"], makers: ["Kowhai test fixture"] });
  });

  it("throws a typed failure for pages it cannot read, and finds no title hints in them", async () => {
    const { reader: imports } = importReader();
    const bytes = new TextEncoder().encode("not a pdf");
    await expect(imports.readPages(bytes)).rejects.toThrow(PdfReadFailure);
    expect(await imports.readTitleHints(bytes)).toEqual({ titles: [], makers: [] });
  });
});
