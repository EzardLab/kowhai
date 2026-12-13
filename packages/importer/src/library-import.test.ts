import { addMember, listPapers, openLibrary, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addImportedPapers } from "./library-import";
import { fixtureText } from "./testing";
import { parseZoteroExport } from "./zotero-export";

function library(): { readonly library: Library; readonly memberId: string } {
  let tick = 0;
  let id = 0;
  const opened = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 13, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(id++).padStart(4, "0")}`,
  });
  const member = addMember(opened, { name: "Ezard", color: "#1F3B2D" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  return { library: opened, memberId: member.value.id };
}

function exported(path: string) {
  const result = parseZoteroExport(fixtureText(path), path);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.papers;
}

describe("addImportedPapers", () => {
  it("adds the 20-paper Zotero export to the library through core", () => {
    const { library: lib, memberId } = library();
    const outcome = addImportedPapers(lib, memberId, exported("zotero/library.json"));
    expect(outcome.failed).toEqual([]);
    expect(outcome.duplicates).toEqual([]);
    expect(outcome.added).toHaveLength(20);
    const stored = listPapers(lib);
    expect(stored).toHaveLength(20);
    expect(stored.find((paper) => paper.doi === "10.1038/nature14539")).toMatchObject({ addedBy: memberId, csl: { title: "Deep learning" } });
    expect(stored.find((paper) => paper.arxivId === "hep-th/9711200")?.csl.title).toBe("The Large N Limit of Superconformal Field Theories and Supergravity");
  });

  it("does not add the same papers twice when the BibTeX copy is imported after the JSON one", () => {
    const { library: lib, memberId } = library();
    addImportedPapers(lib, memberId, exported("zotero/library.json"));
    const second = addImportedPapers(lib, memberId, exported("zotero/library.bib"));
    expect(second.added).toEqual([]);
    expect(second.duplicates).toHaveLength(20);
    expect(listPapers(lib)).toHaveLength(20);
  });

  it("refuses to add papers for someone who is not a member", () => {
    const { library: lib } = library();
    const outcome = addImportedPapers(lib, "stranger", exported("zotero/library.json").slice(0, 2));
    expect(outcome.added).toEqual([]);
    expect(outcome.failed.map((item) => item.message)).toHaveLength(2);
    expect(listPapers(lib)).toEqual([]);
  });
});
