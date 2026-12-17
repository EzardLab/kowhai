import { addMember, listPaperCollections, listPapers, openLibrary, type Library } from "@kowhai/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { fileImportedCollections } from "./collection-import";
import { addImportedPapers } from "./library-import";
import { fixtureText } from "./testing";
import { detectExportFormat, parseZoteroExport } from "./zotero-export";
import { readZoteroRdf } from "./zotero-rdf";

const path = "zotero/library.rdf";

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
  const result = parseZoteroExport(fixtureText(path), path);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result;
}

function tree(opened: Library): Record<string, string[]> {
  const collections = listPaperCollections(opened);
  const papers = new Map(listPapers(opened).map((paper) => [paper.id, paper.csl.title]));
  const names = new Map(collections.map((found) => [found.id, found.name]));
  return Object.fromEntries(
    collections.map((found) => {
      const parent = found.parentId === undefined ? "" : `${names.get(found.parentId) ?? "?"} / `;
      return [`${parent}${found.name}`, found.paperIds.map((paperId) => papers.get(paperId) ?? paperId).sort()];
    }),
  );
}

describe("Zotero RDF export", () => {
  it("is recognised by name and by its first characters", () => {
    expect(detectExportFormat("", "My Library.rdf")).toBe("zotero-rdf");
    expect(detectExportFormat('<?xml version="1.0"?>\n<rdf:RDF>')).toBe("zotero-rdf");
    expect(detectExportFormat("<rdf:RDF xmlns:rdf='x'>")).toBe("zotero-rdf");
  });

  it("reads papers and leaves out attachments, notes and untitled items", () => {
    const result = exported();
    expect(result.format).toBe("zotero-rdf");
    expect(result.papers.map((paper) => paper.csl.title)).toEqual([
      "Deep learning",
      "Attention Is All You Need",
      "Large eddy simulation of thermal striping in a sodium T-junction",
      "Reduced-order modelling of natural circulation in a lead-cooled fast reactor",
    ]);
    expect(result.problems).toEqual([{ where: "item 5", message: "Missing title" }]);
    const [nature, attention, striping, chapter] = result.papers;
    expect(nature).toMatchObject({
      doi: "10.1038/nature14539",
      csl: {
        type: "article-journal",
        "container-title": "Nature",
        volume: "521",
        issue: "7553",
        page: "436-444",
        ISSN: "0028-0836, 1476-4687",
        issued: { "date-parts": [[2015, 5, 28]] },
        URL: "http://www.nature.com/articles/nature14539",
        author: [{ family: "LeCun", given: "Yann" }, { family: "Bengio", given: "Yoshua" }, { family: "Hinton", given: "Geoffrey" }],
        keyword: "Computer science",
        language: "en",
      },
    });
    expect(attention).toMatchObject({ doi: "10.48550/arxiv.1706.03762", arxivId: "1706.03762", csl: { type: "article", publisher: "arXiv" } });
    expect(striping).toMatchObject({
      doi: "10.5555/kowhai.6",
      csl: { type: "paper-conference", "container-title": "Proceedings of the 12th Nuclear Thermal-Hydraulics Meeting", issued: { "date-parts": [[2019]] } },
    });
    expect(chapter).toMatchObject({
      csl: {
        type: "chapter",
        "container-title": "Natural Circulation in Liquid Metal Reactors",
        publisher: "Springer",
        "publisher-place": "Cham",
        editor: [{ family: "Editor", given: "Ada" }],
        author: [{ family: "Author5", given: "Test" }, { family: "Müller", given: "Jörg" }],
        issued: { "date-parts": [[2018, 1]] },
      },
    });
  });

  it("keeps the folders, their nesting and which papers sit in each", () => {
    const result = exported();
    const titles = (indexes: readonly number[]) => indexes.map((index) => result.papers[index]?.csl.title);
    expect(result.collections.map((found) => ({ ...found, paperIndexes: titles(found.paperIndexes) }))).toEqual([
      { key: "#collection_1", name: "Thermal hydraulics", paperIndexes: ["Reduced-order modelling of natural circulation in a lead-cooled fast reactor"] },
      {
        key: "#collection_2",
        name: "Thermal striping",
        parentKey: "#collection_1",
        paperIndexes: ["Large eddy simulation of thermal striping in a sodium T-junction"],
      },
      {
        key: "#collection_3",
        name: "Machine learning",
        paperIndexes: ["Deep learning", "Attention Is All You Need", "Large eddy simulation of thermal striping in a sodium T-junction"],
      },
      { key: "#collection_4", name: "Empty for now", paperIndexes: [] },
    ]);
  });

  it("does not give one article another article's DOI from a journal they share", () => {
    const shared = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:z="http://www.zotero.org/namespaces/export#"
      xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:bib="http://purl.org/net/biblio#">
      <bib:Article rdf:about="#item_1"><z:itemType>journalArticle</z:itemType><dcterms:isPartOf rdf:resource="urn:issn:1"/><dc:title>One</dc:title></bib:Article>
      <bib:Article rdf:about="#item_2"><z:itemType>journalArticle</z:itemType><dcterms:isPartOf rdf:resource="urn:issn:1"/><dc:title>Two</dc:title></bib:Article>
      <bib:Journal rdf:about="urn:issn:1"><dc:title>Shared</dc:title><dc:identifier>DOI 10.5555/one</dc:identifier></bib:Journal>
    </rdf:RDF>`;
    const result = parseZoteroExport(shared, "shared.rdf");
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(result.papers.map((paper) => [paper.csl.title, paper.csl["container-title"], paper.doi])).toEqual([
      ["One", "Shared", undefined],
      ["Two", "Shared", undefined],
    ]);
  });

  it("refuses broken XML and XML that is not RDF", () => {
    expect(parseZoteroExport("<rdf:RDF", "broken.rdf")).toMatchObject({ ok: false });
    expect(readZoteroRdf("<html><body/></html>")).toEqual({ ok: false, message: "This file is not a Zotero RDF export." });
  });

  it("never throws on any text, XML-looking or not", () => {
    const xmlish = fc.array(fc.constantFrom("<", ">", "/", "rdf:RDF", "z:Collection", "dc:title", "&amp;", "&", "\"", "=", " ", "x"), { maxLength: 40 }).map((parts) => parts.join(""));
    fc.assert(
      fc.property(fc.oneof(fc.string(), xmlish), (text) => {
        const result = parseZoteroExport(text, "any.rdf");
        expect(typeof result.ok).toBe("boolean");
      }),
    );
  });

  it("files imported papers into nested collections in the library", () => {
    const { library: opened, memberId } = library();
    const result = exported();
    addImportedPapers(opened, memberId, result.papers);
    const outcome = fileImportedCollections(opened, memberId, result.papers, result.collections);
    expect(outcome).toMatchObject({ created: 4, reused: 0, placed: 5, problems: [] });
    expect(outcome.folders).toEqual([
      { path: ["Thermal hydraulics"], papers: 1 },
      { path: ["Machine learning"], papers: 3 },
      { path: ["Empty for now"], papers: 0 },
      { path: ["Thermal hydraulics", "Thermal striping"], papers: 1 },
    ]);
    expect(tree(opened)).toEqual({
      "Thermal hydraulics": ["Reduced-order modelling of natural circulation in a lead-cooled fast reactor"],
      "Thermal hydraulics / Thermal striping": ["Large eddy simulation of thermal striping in a sodium T-junction"],
      "Machine learning": ["Attention Is All You Need", "Deep learning", "Large eddy simulation of thermal striping in a sodium T-junction"],
      "Empty for now": [],
    });
  });

  it("puts papers already in the library into the folders and reuses folders on a second import", () => {
    const { library: opened, memberId } = library();
    const csl = parseZoteroExport(fixtureText("zotero/library.json"), "zotero/library.json");
    if (!csl.ok) {
      throw new Error(csl.message);
    }
    addImportedPapers(opened, memberId, csl.papers);
    const before = listPapers(opened).length;
    const result = exported();
    const added = addImportedPapers(opened, memberId, result.papers);
    expect(added.added.map((paper) => paper.csl.title)).toEqual([]);
    expect(listPapers(opened)).toHaveLength(before);
    expect(fileImportedCollections(opened, memberId, result.papers, result.collections)).toMatchObject({ created: 4, placed: 5 });
    expect(tree(opened)["Machine learning"]).toEqual(["Attention Is All You Need", "Deep learning", "Large eddy simulation of thermal striping in a sodium T-junction"]);
    expect(fileImportedCollections(opened, memberId, result.papers, result.collections)).toMatchObject({ created: 0, reused: 4, placed: 0, problems: [] });
    expect(listPaperCollections(opened)).toHaveLength(4);
  });

  it("files a folder whose parent loops back to it at the top level instead of failing", () => {
    const { library: opened, memberId } = library();
    const outcome = fileImportedCollections(opened, memberId, [], [
      { key: "a", name: "A", parentKey: "b", paperIndexes: [] },
      { key: "b", name: "B", parentKey: "a", paperIndexes: [] },
      { key: "c", name: "   ", paperIndexes: [] },
      { key: "d", name: "x".repeat(140), parentKey: "c", paperIndexes: [] },
    ]);
    expect(outcome.created).toBe(3);
    expect(outcome.problems).toEqual([{ where: "collection", message: "A collection without a name was left out" }]);
    expect(Object.keys(tree(opened)).sort()).toEqual(["A", "A / B", "x".repeat(100)]);
  });
});
