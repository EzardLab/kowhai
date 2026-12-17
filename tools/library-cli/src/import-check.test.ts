import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importCheck } from "./import-check.ts";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../../../packages/importer/test/fixtures/zotero/${name}`, import.meta.url)), "utf8");
}

describe("importCheck", () => {
  it("summarises a CSL JSON export", () => {
    const summary = importCheck(fixture("library.json"), "library.json");
    expect(summary).toContain("library.json: CSL JSON");
    expect(summary).toContain("papers read: 20");
    expect(summary).toContain("would be added: 20");
    expect(summary).toContain("could not be read: 0");
  });

  it("gives the same counts for the BibTeX copy", () => {
    const summary = importCheck(fixture("library.bib"), "library.bib");
    expect(summary).toContain("library.bib: BibTeX");
    expect(summary).toContain("papers read: 20");
    expect(summary).toContain("would be added: 20");
  });

  it("names the entries it could not read", () => {
    const summary = importCheck(fixture("broken.bib"), "broken.bib");
    expect(summary).toMatch(/could not be read: [1-9]/);
  });

  it("says when a file is not an export", () => {
    expect(importCheck("hello", "notes.txt")).toBe("notes.txt: This file is not a BibTeX, CSL JSON or Zotero RDF export.");
  });
});
