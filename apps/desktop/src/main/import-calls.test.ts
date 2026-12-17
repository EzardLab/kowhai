import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listPaperCollections, listPapers } from "@kowhai/core";
import { createMetadataLookup, pdfSha256 } from "@kowhai/importer";
import { doiOrgRecording, fixtureText, replayHttp } from "@kowhai/importer/testing";
import { describe, expect, it } from "vitest";
import { importExportFile, importIdentifiers, importPdf, paperLabel } from "./import-calls";
import { LibraryHost } from "./library-host";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-import-")), mode: "off", store: undefined });
}

const lookup = () =>
  createMetadataLookup(replayHttp([doiOrgRecording("nature14539"), doiOrgRecording("arxiv-1706.03762"), doiOrgRecording("missing")]).get);

describe("importExportFile", () => {
  it("adds a Zotero export, then reports every paper as repeated the second time", async () => {
    const library = await host();
    const input = { fileName: "library.json", text: fixtureText("zotero/library.json") };
    const first = importExportFile(library, input);
    expect(first.added).toHaveLength(20);
    expect(first.added).toContain("Deep learning");
    expect(first.problems).toEqual([]);
    expect(first.folders).toBeUndefined();
    const second = importExportFile(library, input);
    expect(second.added).toEqual([]);
    expect(second.repeated).toHaveLength(20);
    expect(listPapers(library.library)).toHaveLength(20);
    await library.close();
  });

  it("puts the papers of a Zotero RDF export into its folders, including papers imported before", async () => {
    const library = await host();
    importExportFile(library, { fileName: "library.json", text: fixtureText("zotero/library.json") });
    const result = importExportFile(library, { fileName: "My Library.rdf", text: fixtureText("zotero/library.rdf") });
    expect(result.added).toEqual([]);
    expect(result.repeated).toHaveLength(4);
    expect(result.folders).toEqual([
      "Thermal hydraulics（1 篇）",
      "Machine learning（3 篇）",
      "Empty for now（0 篇）",
      "Thermal hydraulics / Thermal striping（1 篇）",
    ]);
    const collections = listPaperCollections(library.library);
    expect(collections.map((found) => found.name).sort()).toEqual(["Empty for now", "Machine learning", "Thermal hydraulics", "Thermal striping"]);
    const parent = collections.find((found) => found.name === "Thermal hydraulics");
    expect(collections.find((found) => found.name === "Thermal striping")?.parentId).toBe(parent?.id);
    expect(listPapers(library.library)).toHaveLength(20);
    await library.close();
  });

  it("reports a file it cannot read and adds nothing", async () => {
    const library = await host();
    const result = importExportFile(library, { fileName: "notes.txt", text: "hello" });
    expect(result.added).toEqual([]);
    expect(result.problems.map((problem) => problem.where)).toEqual(["notes.txt"]);
    expect(listPapers(library.library)).toEqual([]);
    await library.close();
  });
});

describe("importIdentifiers", () => {
  it("looks up each DOI and arXiv id in the text and adds what it finds", async () => {
    const library = await host();
    const result = await importIdentifiers(library, lookup(), "10.1038/nature14539 and arXiv:1706.03762");
    expect(result.added).toEqual(["Attention Is All You Need", "Deep learning"]);
    expect(listPapers(library.library).find((paper) => paper.arxivId === "1706.03762")).toBeDefined();
    await library.close();
  });

  it("says when the text has no identifier, and keeps lookups that fail as problems", async () => {
    const library = await host();
    expect((await importIdentifiers(library, lookup(), "just words")).problems).toEqual([
      { where: "just words", message: "找不到 DOI 或 arXiv 編號" },
    ]);
    const missing = await importIdentifiers(library, lookup(), "10.5555/kowhai-does-not-exist");
    expect(missing.added).toEqual([]);
    expect(missing.problems).toHaveLength(1);
    await library.close();
  });
});

const pdf = (text: string) => ({ fileName: "paper.pdf", bytes: new TextEncoder().encode(text) });
const pagesOf = (bytes: Uint8Array): Promise<readonly string[]> => Promise.resolve([new TextDecoder().decode(bytes)]);

describe("importPdf", () => {
  it("looks up the DOI on the first page, adds the paper with its file, then reports it as repeated", async () => {
    const library = await host();
    const first = await importPdf(library, pagesOf, lookup(), pdf("Nature 521\nhttps://doi.org/10.1038/nature14539"));
    expect(first).toEqual({ added: ["Deep learning"], repeated: [], problems: [] });
    const papers = listPapers(library.library);
    expect(papers).toHaveLength(1);
    expect(papers[0]?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(papers[0]?.pageCount).toBe(1);
    const stored = await library.readPaperFile(papers[0]?.sha256 ?? "");
    expect(new TextDecoder().decode(stored)).toBe("Nature 521\nhttps://doi.org/10.1038/nature14539");
    const again = await importPdf(library, pagesOf, lookup(), pdf("Nature 521\nhttps://doi.org/10.1038/nature14539"));
    expect(again).toEqual({ added: [], repeated: ["Deep learning"], problems: [] });
    await library.close();
  });

  it("attaches the file to a paper already in the library without one", async () => {
    const library = await host();
    await importIdentifiers(library, lookup(), "10.1038/nature14539");
    const result = await importPdf(library, pagesOf, lookup(), pdf("doi:10.1038/nature14539"));
    expect(result.added).toEqual(["Deep learning"]);
    expect(listPapers(library.library)).toHaveLength(1);
    expect(listPapers(library.library)[0]?.sha256).toBeDefined();
    const other = await importPdf(library, pagesOf, lookup(), pdf("another copy, doi:10.1038/nature14539"));
    expect(other.added).toEqual([]);
    expect(other.problems).toEqual([{ where: "Deep learning", message: "書庫裡這篇已經有另一個 PDF，沒有換掉它" }]);
    await library.close();
  });

  it("asks for a DOI when the first pages have none, and adds and stores nothing", async () => {
    const library = await host();
    const bytes = pdf("A paper with no identifier");
    const result = await importPdf(library, pagesOf, lookup(), bytes);
    expect(result.problems).toEqual([{ where: "paper.pdf", message: "前 2 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI" }]);
    expect(listPapers(library.library)).toEqual([]);
    expect(await library.readPaperFile(pdfSha256(bytes.bytes))).toBeUndefined();
    await library.close();
  });

  it("reports a PDF it cannot read or look up, and adds nothing", async () => {
    const library = await host();
    const unreadable = await importPdf(library, () => Promise.reject(new Error("bad xref")), lookup(), pdf("x"));
    expect(unreadable.problems.map((line) => line.message)).toEqual(["無法讀取這個 PDF：bad xref"]);
    const missing = await importPdf(library, pagesOf, lookup(), pdf("doi:10.5555/kowhai-does-not-exist"));
    expect(missing.problems).toHaveLength(1);
    expect(missing.problems[0]?.message).toMatch(/^查不到它的資料（.+），請在下方貼上它的 DOI$/u);
    expect(listPapers(library.library)).toEqual([]);
    await library.close();
  });
});

describe("paperLabel", () => {
  it("falls back to the DOI, then the arXiv id", () => {
    expect(paperLabel({ csl: { title: " " }, doi: "10.1/x" })).toBe("10.1/x");
    expect(paperLabel({ csl: { title: " " }, arxivId: "1706.03762" })).toBe("arXiv:1706.03762");
    expect(paperLabel({ csl: { title: " " } })).toBe("（沒有標題）");
  });
});
