import { addMember, getPaper, listPapers, openLibrary, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addImportedPapers } from "./library-import";
import { attachImportedFile } from "./pdf-library";
import { fixtureText } from "./testing";
import { parseZoteroExport } from "./zotero-export";
import { readZoteroRdf } from "./zotero-rdf";

const withFiles = "zotero/with-files/Exported Items.rdf";
const sha = (digit: string): string => digit.repeat(64);

function library(): { readonly library: Library; readonly memberId: string } {
  let tick = 0;
  let id = 0;
  const opened = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(id++).padStart(4, "0")}`,
  });
  const member = addMember(opened, { name: "Ezard", color: "#1F3B2D" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  return { library: opened, memberId: member.value.id };
}

function exported() {
  const result = parseZoteroExport(fixtureText(withFiles), withFiles);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result;
}

function titled(title: string) {
  const result = exported();
  const index = result.papers.findIndex((paper) => paper.csl.title === title);
  const paper = result.papers[index];
  if (paper === undefined) {
    throw new Error(`No paper ${title}`);
  }
  return { result, index, paper };
}

describe("PDFs in a Zotero RDF export with files", () => {
  it("lists each paper's PDFs in the order Zotero wrote them and leaves out snapshots and loose files", () => {
    const read = readZoteroRdf(fixtureText(withFiles));
    if (!read.ok) {
      throw new Error(read.message);
    }
    const files = new Map(read.items.map((item) => [item.key, item.files]));
    expect(files.get("http://www.nature.com/articles/nature14539")).toEqual(["files/7/LeCun et al. - 2015 - Deep learning.pdf"]);
    expect(files.get("http://arxiv.org/abs/1706.03762")).toEqual([
      "files/20/Vaswani et al. - 2017 - Attention Is All You Need.pdf",
      "files/22/Attention supplement.pdf",
    ]);
    expect(files.get("#item_11")).toEqual(["files/23/Thermal striping.pdf"]);
    expect(files.get("#item_12")).toEqual(["files/24/Reduced order.pdf"]);
    expect([...read.items.values()].flatMap((item) => item.files)).not.toContain("files/25/Loose notes.pdf");
  });

  it("reads a path written as rdf:resource as well as z:path", () => {
    const older = fixtureText(withFiles).replaceAll("<z:path ", "<rdf:resource ");
    expect(older).not.toContain("<z:path ");
    expect(readZoteroRdf(older)).toEqual(readZoteroRdf(fixtureText(withFiles)));
  });

  it("gives no files for an export made without 匯出檔案", () => {
    const read = readZoteroRdf(fixtureText("zotero/library.rdf"));
    if (!read.ok) {
      throw new Error(read.message);
    }
    expect(read.items.every((item) => item.files.length === 0)).toBe(true);
  });

  it("ties each file list to the paper it belongs to", () => {
    const { result, index } = titled("Attention Is All You Need");
    expect(result.attachments).toContainEqual({
      paperIndex: index,
      paths: ["files/20/Vaswani et al. - 2017 - Attention Is All You Need.pdf", "files/22/Attention supplement.pdf"],
    });
    expect(result.attachments).toHaveLength(4);
  });

  it("has no attachments for CSL JSON", () => {
    const result = parseZoteroExport(fixtureText("zotero/library.json"), "library.json");
    expect(result.ok && result.attachments).toEqual([]);
  });
});

describe("attachImportedFile", () => {
  it("attaches a PDF to the imported paper it belongs to", () => {
    const { library: lib, memberId } = library();
    const { result, paper } = titled("Attention Is All You Need");
    addImportedPapers(lib, memberId, result.papers);
    const outcome = attachImportedFile(lib, paper, { sha256: sha("a") });
    expect(outcome.kind).toBe("attached");
    const stored = listPapers(lib).find((each) => each.csl.title === "Attention Is All You Need");
    expect(stored?.sha256).toBe(sha("a"));
  });

  it("reports the same file again as already attached", () => {
    const { library: lib, memberId } = library();
    const { result, paper } = titled("Attention Is All You Need");
    addImportedPapers(lib, memberId, result.papers);
    attachImportedFile(lib, paper, { sha256: sha("a") });
    expect(attachImportedFile(lib, paper, { sha256: sha("a") }).kind).toBe("already-attached");
  });

  it("keeps a different PDF the paper already has", () => {
    const { library: lib, memberId } = library();
    const { result, paper } = titled("Attention Is All You Need");
    addImportedPapers(lib, memberId, result.papers);
    attachImportedFile(lib, paper, { sha256: sha("a") });
    const outcome = attachImportedFile(lib, paper, { sha256: sha("b") });
    expect(outcome.kind).toBe("has-other-file");
    const stored = listPapers(lib).find((each) => each.csl.title === "Attention Is All You Need");
    expect(stored?.sha256).toBe(sha("a"));
  });

  it("does not give one PDF to two papers", () => {
    const { library: lib, memberId } = library();
    const result = exported();
    addImportedPapers(lib, memberId, result.papers);
    const [first, second] = result.papers;
    if (first === undefined || second === undefined) {
      throw new Error("Need two papers");
    }
    attachImportedFile(lib, first, { sha256: sha("c") });
    const outcome = attachImportedFile(lib, second, { sha256: sha("c") });
    expect(outcome.kind).toBe("file-on-other-paper");
    expect(outcome.kind === "file-on-other-paper" && outcome.paper.csl.title).toBe(first.csl.title);
  });

  it("does nothing for a paper that is not in the library", () => {
    const { library: lib } = library();
    const { paper } = titled("Attention Is All You Need");
    expect(attachImportedFile(lib, paper, { sha256: sha("a") }).kind).toBe("not-in-library");
  });

  it("attaches to a paper that was imported earlier without its PDF", () => {
    const { library: lib, memberId } = library();
    const json = parseZoteroExport(fixtureText("zotero/library.json"), "library.json");
    if (!json.ok) {
      throw new Error(json.message);
    }
    addImportedPapers(lib, memberId, json.papers);
    const before = listPapers(lib).length;
    const { paper } = titled("Attention Is All You Need");
    const outcome = attachImportedFile(lib, paper, { sha256: sha("d") });
    expect(outcome.kind).toBe("attached");
    expect(listPapers(lib)).toHaveLength(before);
    expect(outcome.kind === "attached" && getPaper(lib, outcome.paper.id)?.sha256).toBe(sha("d"));
  });
});
