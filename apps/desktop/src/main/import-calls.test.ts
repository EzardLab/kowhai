import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listPapers } from "@kowhai/core";
import { createMetadataLookup } from "@kowhai/importer";
import { doiOrgRecording, fixtureText, replayHttp } from "@kowhai/importer/testing";
import { describe, expect, it } from "vitest";
import { importExportFile, importIdentifiers, paperLabel } from "./import-calls";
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
    const second = importExportFile(library, input);
    expect(second.added).toEqual([]);
    expect(second.repeated).toHaveLength(20);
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

describe("paperLabel", () => {
  it("falls back to the DOI, then the arXiv id", () => {
    expect(paperLabel({ csl: { title: " " }, doi: "10.1/x" })).toBe("10.1/x");
    expect(paperLabel({ csl: { title: " " }, arxivId: "1706.03762" })).toBe("arXiv:1706.03762");
    expect(paperLabel({ csl: { title: " " } })).toBe("（沒有標題）");
  });
});
