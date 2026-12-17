import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPdfPages } from "./pdf-page-reader";

describe("readPdfPages", () => {
  it("reads the text of each page", async () => {
    const pages = await readPdfPages(await readFile(join(import.meta.dirname, "../../e2e/fixtures/sample-paper.pdf")));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("Kowhai sample paper");
  });

  it("throws a plain reason when the bytes are not a PDF", async () => {
    await expect(readPdfPages(new TextEncoder().encode("not a pdf"))).rejects.toThrow(/\S/u);
  });
});
