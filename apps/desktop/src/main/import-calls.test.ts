import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { addPaper, listPaperCollections, listPapers } from "@kowhai/core";
import { sha256Of } from "@kowhai/sync";
import { createMetadataLookup, pdfSha256, type PdfTitleReader } from "@kowhai/importer";
import { doiOrgRecording, fixtureText, replayHttp } from "@kowhai/importer/testing";
import { describe, expect, it, vi } from "vitest";
import { attachPdf, importExportFile, importIdentifiers, importPdf, paperLabel } from "./import-calls";
import { LibraryHost } from "./library-host";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-import-")), mode: "off", store: undefined });
}

const lookup = () =>
  createMetadataLookup(replayHttp([doiOrgRecording("nature14539"), doiOrgRecording("arxiv-1706.03762"), doiOrgRecording("missing")]).get);

const rdfName = "Exported Items.rdf";
const zoteroPdf = (label: string): Uint8Array => new TextEncoder().encode(`%PDF-1.4\n% ${label}\n%%EOF\n`);

async function zoteroExport(files: Readonly<Record<string, string>>): Promise<string> {
  const folder = join(await mkdtemp(join(tmpdir(), "kowhai-zotero-")), "Exported Items");
  await mkdir(folder, { recursive: true });
  const rdfPath = join(folder, rdfName);
  await writeFile(rdfPath, fixtureText("zotero/with-files/Exported Items.rdf"));
  for (const [path, label] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), zoteroPdf(label));
  }
  return rdfPath;
}

const allFiles = {
  "files/7/LeCun et al. - 2015 - Deep learning.pdf": "deep",
  "files/20/Vaswani et al. - 2017 - Attention Is All You Need.pdf": "attention",
  "files/22/Attention supplement.pdf": "supplement",
  "files/24/Reduced order.pdf": "reduced",
};

const withFilesInput = (path: string) => ({ fileName: rdfName, text: fixtureText("zotero/with-files/Exported Items.rdf"), path });

function stored(library: LibraryHost, title: string): string | undefined {
  return listPapers(library.library).find((paper) => paper.csl.title === title)?.sha256;
}

describe("importExportFile with Zotero files", () => {
  it("stores each paper's first PDF with it and says which PDFs were missing", async () => {
    const library = await host();
    const result = await importExportFile(library, withFilesInput(await zoteroExport(allFiles)));
    expect(result.pdfs).toEqual({ added: 3, missing: 1 });
    expect(result.problems.map((problem) => problem.message)).toContainEqual(expect.stringContaining("files/23/Thermal striping.pdf"));
    const attention = stored(library, "Attention Is All You Need");
    expect(attention).toBe(sha256Of(zoteroPdf("attention")));
    expect(await library.readPaperFile(attention ?? "")).toEqual(zoteroPdf("attention"));
    expect(stored(library, "Deep learning")).toBe(sha256Of(zoteroPdf("deep")));
    expect(await library.paperFiles.has(sha256Of(zoteroPdf("supplement")))).toBe(false);
    await library.close();
  });

  it("falls back to a paper's second PDF when the first is missing", async () => {
    const library = await host();
    const rest = Object.fromEntries(Object.entries(allFiles).filter(([path]) => !path.startsWith("files/20/")));
    const result = await importExportFile(library, withFilesInput(await zoteroExport(rest)));
    expect(result.pdfs).toEqual({ added: 3, missing: 1 });
    expect(stored(library, "Attention Is All You Need")).toBe(sha256Of(zoteroPdf("supplement")));
    await library.close();
  });

  it("gives PDFs to papers imported earlier and changes nothing on a second import", async () => {
    const library = await host();
    await importExportFile(library, { fileName: "library.json", text: fixtureText("zotero/library.json") });
    const path = await zoteroExport(allFiles);
    const first = await importExportFile(library, withFilesInput(path));
    expect(first.pdfs).toEqual({ added: 3, missing: 1 });
    expect(stored(library, "Deep learning")).toBe(sha256Of(zoteroPdf("deep")));
    const second = await importExportFile(library, withFilesInput(path));
    expect(second.pdfs).toEqual({ added: 0, missing: 1 });
    expect(second.problems.filter((problem) => problem.message.includes("另一個 PDF"))).toEqual([]);
    expect(listPapers(library.library)).toHaveLength(20);
    await library.close();
  });

  it("keeps a different PDF a paper already has", async () => {
    const library = await host();
    await importExportFile(library, withFilesInput(await zoteroExport(allFiles)));
    const changed = await zoteroExport({ ...allFiles, "files/7/LeCun et al. - 2015 - Deep learning.pdf": "deep, newer copy" });
    const result = await importExportFile(library, withFilesInput(changed));
    expect(result.problems).toContainEqual({ where: "Deep learning", message: "書庫裡這篇已經有另一個 PDF，沒有換掉它" });
    expect(stored(library, "Deep learning")).toBe(sha256Of(zoteroPdf("deep")));
    await library.close();
  });

  it("says once that the export has no files when none of them are there", async () => {
    const library = await host();
    const result = await importExportFile(library, withFilesInput(await zoteroExport({})));
    expect(result.pdfs).toEqual({ added: 0, missing: 4 });
    const aboutPdfs = result.problems.filter((problem) => problem.message.includes("PDF"));
    expect(aboutPdfs.map((problem) => problem.where)).toEqual([rdfName]);
    expect(aboutPdfs[0]?.message).toContain("勾「匯出檔案」");
    await library.close();
  });

  it("imports the papers but no PDFs when it does not know where the file came from", async () => {
    const library = await host();
    const result = await importExportFile(library, { fileName: rdfName, text: fixtureText("zotero/with-files/Exported Items.rdf") });
    expect(result.added).toHaveLength(4);
    expect(result.pdfs).toBeUndefined();
    expect(result.problems.map((problem) => problem.where)).toContain(rdfName);
    await library.close();
  });

  it("refuses a path that does not name the file it claims", async () => {
    const library = await host();
    const path = await zoteroExport(allFiles);
    const result = await importExportFile(library, { ...withFilesInput(path), path: join(dirname(path), "other.rdf") });
    expect(result.pdfs).toBeUndefined();
    expect(listPapers(library.library).every((paper) => paper.sha256 === undefined)).toBe(true);
    await library.close();
  });

  it("reads no PDFs from a folder whose .rdf file is not the one imported", async () => {
    const library = await host();
    const path = await zoteroExport(allFiles);
    await writeFile(path, "<rdf:RDF/>");
    const result = await importExportFile(library, withFilesInput(path));
    expect(result.added).toHaveLength(4);
    expect(result.pdfs).toBeUndefined();
    expect(listPapers(library.library).every((paper) => paper.sha256 === undefined)).toBe(true);
    await library.close();
  });

  it("reads no PDFs when the named .rdf file is not there", async () => {
    const library = await host();
    const path = await zoteroExport(allFiles);
    const result = await importExportFile(library, { ...withFilesInput(path), path: join(dirname(dirname(path)), rdfName) });
    expect(result.pdfs).toBeUndefined();
    expect(listPapers(library.library).every((paper) => paper.sha256 === undefined)).toBe(true);
    await library.close();
  });
});

describe("importExportFile", () => {
  it("adds a Zotero export, then reports every paper as repeated the second time", async () => {
    const library = await host();
    const input = { fileName: "library.json", text: fixtureText("zotero/library.json") };
    const first = await importExportFile(library, input);
    expect(first.added).toHaveLength(20);
    expect(first.added).toContain("Deep learning");
    expect(first.problems).toEqual([]);
    expect(first.folders).toBeUndefined();
    const second = await importExportFile(library, input);
    expect(second.added).toEqual([]);
    expect(second.repeated).toHaveLength(20);
    expect(listPapers(library.library)).toHaveLength(20);
    await library.close();
  });

  it("puts the papers of a Zotero RDF export into its folders, including papers imported before", async () => {
    const library = await host();
    await importExportFile(library, { fileName: "library.json", text: fixtureText("zotero/library.json") });
    const result = await importExportFile(library, { fileName: "My Library.rdf", text: fixtureText("zotero/library.rdf") });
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
    const result = await importExportFile(library, { fileName: "notes.txt", text: "hello" });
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
const noTitles: PdfTitleReader = () => Promise.resolve({ titles: [], makers: [] });
const storedTitle =
  (title: string): PdfTitleReader =>
  () =>
    Promise.resolve({ titles: [title], makers: ["pdfTeX-1.40.25"] });

describe("importPdf", () => {
  it("looks up the DOI on the first page, adds the paper with its file, then reports it as repeated", async () => {
    const library = await host();
    const first = await importPdf(library, pagesOf, noTitles, lookup(), pdf("Nature 521\nhttps://doi.org/10.1038/nature14539"));
    const papers = listPapers(library.library);
    expect(first).toEqual({ added: ["Deep learning"], repeated: [], problems: [], paperIds: [papers[0]?.id] });
    expect(papers).toHaveLength(1);
    expect(papers[0]?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(papers[0]?.pageCount).toBe(1);
    const stored = await library.readPaperFile(papers[0]?.sha256 ?? "");
    expect(new TextDecoder().decode(stored)).toBe("Nature 521\nhttps://doi.org/10.1038/nature14539");
    const again = await importPdf(library, pagesOf, noTitles, lookup(), pdf("Nature 521\nhttps://doi.org/10.1038/nature14539"));
    expect(again).toEqual({ added: [], repeated: ["Deep learning"], problems: [], paperIds: [papers[0]?.id] });
    await library.close();
  });

  it("attaches the file to a paper already in the library without one", async () => {
    const library = await host();
    await importIdentifiers(library, lookup(), "10.1038/nature14539");
    const result = await importPdf(library, pagesOf, noTitles, lookup(), pdf("doi:10.1038/nature14539"));
    expect(result.added).toEqual(["Deep learning"]);
    expect(listPapers(library.library)).toHaveLength(1);
    expect(listPapers(library.library)[0]?.sha256).toBeDefined();
    const other = await importPdf(library, pagesOf, noTitles, lookup(), pdf("another copy, doi:10.1038/nature14539"));
    expect(other.added).toEqual([]);
    expect(other.problems).toEqual([{ where: "Deep learning", message: "書庫裡這篇已經有另一個 PDF，沒有換掉它" }]);
    await library.close();
  });

  it("asks for a DOI when the first pages have none, and adds and stores nothing", async () => {
    const library = await host();
    const bytes = pdf("A paper with no identifier");
    const result = await importPdf(library, pagesOf, noTitles, lookup(), bytes);
    expect(result.problems).toEqual([{ where: "paper.pdf", message: "前 2 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI" }]);
    expect(listPapers(library.library)).toEqual([]);
    expect(await library.readPaperFile(pdfSha256(bytes.bytes))).toBeUndefined();
    await library.close();
  });

  it("names a PDF after its file when asked and no DOI or arXiv id is found, then reports it as repeated", async () => {
    const library = await host();
    const input = { ...pdf("A paper with no identifier"), fileName: "Learning_to_rank.pdf", orFileName: true };
    const first = await importPdf(library, pagesOf, noTitles, lookup(), input);
    const papers = listPapers(library.library);
    expect(papers).toHaveLength(1);
    expect(papers[0]?.csl.title).toBe("Learning to rank");
    expect(papers[0]?.sha256).toBe(pdfSha256(input.bytes));
    expect(first).toEqual({ added: ["Learning to rank"], repeated: [], problems: [], paperIds: [papers[0]?.id], titleGuessedFrom: "file-name" });
    expect(await library.readPaperFile(pdfSha256(input.bytes))).toBeDefined();
    const again = await importPdf(library, pagesOf, noTitles, lookup(), input);
    expect(again).toEqual({ added: [], repeated: ["Learning to rank"], problems: [], paperIds: [papers[0]?.id] });
    await library.close();
  });

  it("names a PDF after its file when asked and its DOI cannot be looked up", async () => {
    const library = await host();
    const result = await importPdf(library, pagesOf, noTitles, lookup(), { ...pdf("doi:10.5555/kowhai-does-not-exist"), orFileName: true });
    expect(result.added).toEqual(["paper"]);
    expect(result.titleGuessedFrom).toBe("file-name");
    expect(listPapers(library.library).map((paper) => paper.csl.title)).toEqual(["paper"]);
    await library.close();
  });

  it("names a PDF after the title stored in it when asked and no DOI or arXiv id is found", async () => {
    const library = await host();
    const input = { ...pdf("A paper with no identifier"), fileName: "rom_v3_final.pdf", orFileName: true };
    const result = await importPdf(library, pagesOf, storedTitle("Reduced-order models of reactor cooling"), lookup(), input);
    const papers = listPapers(library.library);
    expect(papers.map((paper) => paper.csl.title)).toEqual(["Reduced-order models of reactor cooling"]);
    expect(result).toEqual({
      added: ["Reduced-order models of reactor cooling"],
      repeated: [],
      problems: [],
      paperIds: [papers[0]?.id],
      titleGuessedFrom: "pdf-metadata",
    });
    await library.close();
  });

  it("names a PDF after its file when the title stored in it is not a real title", async () => {
    const library = await host();
    const input = { ...pdf("A paper with no identifier"), fileName: "Learning_to_rank.pdf", orFileName: true };
    const result = await importPdf(library, pagesOf, storedTitle("Microsoft Word - draft.docx"), lookup(), input);
    expect(result.added).toEqual(["Learning to rank"]);
    expect(result.titleGuessedFrom).toBe("file-name");
    await library.close();
  });

  it("adds two PDFs that share a template title as two papers", async () => {
    const library = await host();
    const template = storedTitle("Paper Title (use style: paper title)");
    const first = await importPdf(library, pagesOf, template, lookup(), { ...pdf("Gas plumes on platforms"), fileName: "gas_plumes.pdf", orFileName: true });
    const second = await importPdf(library, pagesOf, template, lookup(), { ...pdf("Wind loads on topsides"), fileName: "wind_loads.pdf", orFileName: true });
    expect([first.added, second.added]).toEqual([["gas plumes"], ["wind loads"]]);
    expect(second.problems).toEqual([]);
    expect(listPapers(library.library)).toHaveLength(2);
    await library.close();
  });

  it("names a PDF after its file when its stored title belongs to a paper with another file", async () => {
    const library = await host();
    const shared = storedTitle("Quarterly progress notes");
    await importPdf(library, pagesOf, shared, lookup(), { ...pdf("March notes"), fileName: "notes_march.pdf", orFileName: true });
    const second = await importPdf(library, pagesOf, shared, lookup(), { ...pdf("June notes"), fileName: "notes_june.pdf", orFileName: true });
    expect(second).toMatchObject({ added: ["notes june"], problems: [], titleGuessedFrom: "file-name" });
    expect(listPapers(library.library).map((paper) => paper.csl.title).sort()).toEqual(["Quarterly progress notes", "notes june"]);
    await library.close();
  });

  it("reads the stored title only when it has to guess one", async () => {
    const library = await host();
    const readTitles = vi.fn(noTitles);
    await importPdf(library, pagesOf, readTitles, lookup(), { ...pdf("doi:10.1038/nature14539"), orFileName: true });
    await importPdf(library, pagesOf, readTitles, lookup(), pdf("A paper with no identifier"));
    expect(readTitles).not.toHaveBeenCalled();
    await library.close();
  });

  it("still refuses a PDF it cannot read when asked to name it after its file", async () => {
    const library = await host();
    const result = await importPdf(library, () => Promise.reject(new Error("bad xref")), noTitles, lookup(), { ...pdf("x"), orFileName: true });
    expect(result.problems.map((line) => line.message)).toEqual(["無法讀取這個 PDF：bad xref"]);
    expect(listPapers(library.library)).toEqual([]);
    await library.close();
  });

  it("reports a PDF it cannot read or look up, and adds nothing", async () => {
    const library = await host();
    const unreadable = await importPdf(library, () => Promise.reject(new Error("bad xref")), noTitles, lookup(), pdf("x"));
    expect(unreadable.problems.map((line) => line.message)).toEqual(["無法讀取這個 PDF：bad xref"]);
    const missing = await importPdf(library, pagesOf, noTitles, lookup(), pdf("doi:10.5555/kowhai-does-not-exist"));
    expect(missing.problems).toHaveLength(1);
    expect(missing.problems[0]?.message).toMatch(/^查不到它的資料（.+），請在下方貼上它的 DOI$/u);
    expect(listPapers(library.library)).toEqual([]);
    await library.close();
  });
});

function paperWithoutPdf(library: LibraryHost, title: string): string {
  const added = addPaper(library.library, library.owner().id, { csl: { type: "article-journal", title } });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return added.value.id;
}

const attachInput = (paperId: string, text: string) => ({ paperId, ...pdf(text) });
const onePage = (): Promise<number | undefined> => Promise.resolve(1);

describe("attachPdf", () => {
  it("stores the chosen PDF with a paper that had none, with no lookup", async () => {
    const library = await host();
    const paperId = paperWithoutPdf(library, "A report with no DOI");
    const input = attachInput(paperId, "A report with no DOI");
    expect(await attachPdf(library, onePage, input)).toEqual({ ok: true });
    const paper = listPapers(library.library).find((each) => each.id === paperId);
    expect(paper?.sha256).toBe(pdfSha256(input.bytes));
    expect(paper?.pageCount).toBe(1);
    expect(await library.readPaperFile(pdfSha256(input.bytes))).toEqual(input.bytes);
    expect(await attachPdf(library, onePage, input)).toEqual({ ok: true });
    await library.close();
  });

  it("attaches a password-protected PDF without a page count", async () => {
    const library = await host();
    const paperId = paperWithoutPdf(library, "Locked");
    const input = attachInput(paperId, "locked");
    expect(await attachPdf(library, () => Promise.resolve(undefined), input)).toEqual({ ok: true });
    const paper = listPapers(library.library).find((each) => each.id === paperId);
    expect(paper?.sha256).toBe(pdfSha256(input.bytes));
    expect(paper?.pageCount).toBeUndefined();
    await library.close();
  });

  it("leaves the paper without a PDF when the file cannot be stored", async () => {
    const library = await host();
    const paperId = paperWithoutPdf(library, "Disk full");
    vi.spyOn(library, "savePaperFile").mockRejectedValue(new Error("ENOSPC"));
    await expect(attachPdf(library, onePage, attachInput(paperId, "full"))).rejects.toThrow("ENOSPC");
    expect(listPapers(library.library).find((each) => each.id === paperId)?.sha256).toBeUndefined();
    await library.close();
  });

  it("keeps a paper's other PDF and does not give one file to two papers", async () => {
    const library = await host();
    const first = paperWithoutPdf(library, "First");
    const second = paperWithoutPdf(library, "Second");
    await attachPdf(library, onePage, attachInput(first, "one"));
    expect(await attachPdf(library, onePage, attachInput(first, "two"))).toEqual({ ok: false, message: "這篇已經有另一個 PDF，沒有換掉它" });
    expect(await attachPdf(library, onePage, attachInput(second, "one"))).toEqual({ ok: false, message: "這個 PDF 已經是「First」的，沒有再放一次" });
    expect(await library.readPaperFile(pdfSha256(pdf("two").bytes))).toBeUndefined();
    await library.close();
  });

  it("reports a PDF it cannot read or a paper that is gone, and stores nothing", async () => {
    const library = await host();
    const paperId = paperWithoutPdf(library, "Broken");
    const unreadable = await attachPdf(library, () => Promise.reject(new Error("bad xref")), attachInput(paperId, "x"));
    expect(unreadable).toEqual({ ok: false, message: "無法讀取這個 PDF：bad xref" });
    expect(await attachPdf(library, onePage, attachInput("gone", "y"))).toEqual({ ok: false, message: "書庫裡找不到這篇論文" });
    expect(listPapers(library.library).find((each) => each.id === paperId)?.sha256).toBeUndefined();
    expect(await library.readPaperFile(pdfSha256(pdf("y").bytes))).toBeUndefined();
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

describe("imports that cannot keep the PDF", () => {
  it("adds no paper for a PDF that could not be stored", async () => {
    const library = await host();
    vi.spyOn(library, "savePaperFile").mockRejectedValue(new Error("ENOSPC"));
    await expect(importPdf(library, pagesOf, noTitles, lookup(), pdf("doi:10.1038/nature14539"))).rejects.toThrow("ENOSPC");
    expect(listPapers(library.library)).toEqual([]);
    await library.close();
  });

  it("marks no paper of a Zotero export with a PDF that could not be stored", async () => {
    const library = await host();
    vi.spyOn(library, "savePaperFile").mockRejectedValue(new Error("ENOSPC"));
    await expect(importExportFile(library, withFilesInput(await zoteroExport(allFiles)))).rejects.toThrow("ENOSPC");
    expect(listPapers(library.library).length).toBeGreaterThan(0);
    expect(listPapers(library.library).filter((paper) => paper.sha256 !== undefined)).toEqual([]);
    await library.close();
  });
});
