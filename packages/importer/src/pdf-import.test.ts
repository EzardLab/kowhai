import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createMetadataLookup, type LookupResult, type MetadataLookup } from "./lookup";
import { charactersSearched, identifyPdf, maxLookups, pdfIdentifiers, pdfSha256, type PageTextReader } from "./pdf-import";
import { doiOrgRecording, replayHttp } from "./testing";

const recordings = ["nature14539", "arxiv-1706.03762", "arxiv-hep-th-9711200", "missing", "landing-page", "server-error"].map(doiOrgRecording);
const bytes = new TextEncoder().encode("%PDF-1.7 test bytes");

function pagesOf(pages: readonly string[]): PageTextReader {
  return () => Promise.resolve(pages);
}

describe("pdfSha256", () => {
  it("gives the SHA-256 of the bytes in lower-case hex", () => {
    expect(pdfSha256(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("pdfIdentifiers", () => {
  it("puts the arXiv stamp first even when the page text ends with it", () => {
    const page = [
      "Attention Is All You Need",
      "Builds on doi:10.1038/nature14539 and arXiv:1409.0473.",
      "arXiv:1706.03762v7 [cs.CL] 2 Aug 2023",
    ].join("\n");
    expect(pdfIdentifiers([page])).toEqual([
      { kind: "arxiv", arxivId: "1706.03762", version: 7 },
      { kind: "doi", doi: "10.1038/nature14539" },
      { kind: "arxiv", arxivId: "1409.0473" },
    ]);
  });

  it("keeps the text order of identifiers when there is no stamp", () => {
    const page = "Journal of Tests. https://doi.org/10.5555/first-paper\nCites arXiv:1409.0473 and doi:10.5555/second.";
    expect(pdfIdentifiers([page])).toEqual([
      { kind: "doi", doi: "10.5555/first-paper" },
      { kind: "arxiv", arxivId: "1409.0473" },
      { kind: "doi", doi: "10.5555/second" },
    ]);
  });

  it("reads only the first two pages", () => {
    expect(pdfIdentifiers(["title page", "abstract", "References: doi:10.5555/cited"])).toEqual([]);
    expect(pdfIdentifiers(["title page", "doi:10.5555/on-page-two"])).toEqual([{ kind: "doi", doi: "10.5555/on-page-two" }]);
  });

  it("joins a DOI that the PDF broke at the end of a line after a slash or hyphen", () => {
    expect(pdfIdentifiers(["DOI: 10.1038/\nnature14539\nReceived 2014"])).toEqual([{ kind: "doi", doi: "10.1038/nature14539" }]);
    expect(pdfIdentifiers(["https://doi.org/10.5555/kowhai-\nlanding-page"])).toEqual([{ kind: "doi", doi: "10.5555/kowhai-landing-page" }]);
  });

  it("does not join a DOI with the next sentence after a full stop", () => {
    expect(pdfIdentifiers(["doi:10.1038/nature14539.\nReceived 2014"])).toEqual([{ kind: "doi", doi: "10.1038/nature14539" }]);
  });

  it.each([
    ["a DOI prefix repeated with no line break", "10.1234/".repeat(250_000)],
    ["one DOI followed by two million dots", `10.1234/${".".repeat(2_000_000)}x`],
    ["DOIs that almost break at a line end", `10.1234/${"-".repeat(290)} \t`.repeat(7000)],
  ])("searches a hostile 2 MB page quickly: %s", (_name, page) => {
    const started = performance.now();
    pdfIdentifiers([page, page]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it(`searches only the first ${String(charactersSearched)} characters of a page`, () => {
    const far = `${" ".repeat(charactersSearched)}doi:10.1038/nature14539`;
    expect(pdfIdentifiers([far])).toEqual([]);
    expect(pdfIdentifiers([`Nature. doi:10.1038/nature14539 ${" ".repeat(charactersSearched)}`])).toEqual([{ kind: "doi", doi: "10.1038/nature14539" }]);
  });

  it("lists an arXiv DOI and the same arXiv stamp once", () => {
    const page = "arXiv:1706.03762v7 [cs.CL] 2 Aug 2023\nhttps://doi.org/10.48550/arXiv.1706.03762";
    expect(pdfIdentifiers([page])).toEqual([{ kind: "arxiv", arxivId: "1706.03762", version: 7 }]);
  });
});

describe("identifyPdf", () => {
  it("identifies an arXiv preprint from its stamp and keeps the file's hash and page count", async () => {
    const http = replayHttp(recordings);
    const result = await identifyPdf(
      bytes,
      pagesOf(["Attention Is All You Need\nAshish Vaswani\narXiv:1706.03762v7 [cs.CL] 2 Aug 2023", "1 Introduction", "2 Background"]),
      createMetadataLookup(http.get),
    );
    expect(result).toMatchObject({
      ok: true,
      file: { sha256: pdfSha256(bytes), pageCount: 3 },
      identifier: { kind: "arxiv", arxivId: "1706.03762" },
      paper: { arxivId: "1706.03762", csl: { title: "Attention Is All You Need" } },
    });
    expect(http.requests).toHaveLength(1);
  });

  it("identifies a journal article from the DOI on its first page", async () => {
    const http = replayHttp(recordings);
    const result = await identifyPdf(bytes, pagesOf(["Deep learning\nNature 521 (2015)\ndoi:10.1038/nature14539"]), createMetadataLookup(http.get));
    expect(result).toMatchObject({ ok: true, paper: { doi: "10.1038/nature14539", csl: { title: "Deep learning" } }, file: { pageCount: 1 } });
  });

  it("moves on to the next identifier when the first one has no record", async () => {
    const http = replayHttp(recordings);
    const page = "doi:10.5555/kowhai-does-not-exist\ndoi:10.1038/nature14539";
    const result = await identifyPdf(bytes, pagesOf([page]), createMetadataLookup(http.get));
    expect(result).toMatchObject({ ok: true, identifier: { kind: "doi", doi: "10.1038/nature14539" } });
    expect(http.requests.map((request) => request.url)).toEqual([
      "https://doi.org/10.5555/kowhai-does-not-exist",
      "https://doi.org/10.1038/nature14539",
    ]);
  });

  it(`stops after ${maxLookups} failed lookups and says which identifiers it tried`, async () => {
    const http = replayHttp(recordings);
    const page = [
      "doi:10.5555/kowhai-does-not-exist",
      "doi:10.5555/kowhai-server-error",
      "doi:10.5555/kowhai-landing-page",
      "doi:10.1038/nature14539",
    ].join("\n");
    const result = await identifyPdf(bytes, pagesOf([page, "page two"]), createMetadataLookup(http.get));
    expect(result).toMatchObject({
      ok: false,
      reason: "lookup-failed",
      file: { sha256: pdfSha256(bytes), pageCount: 2 },
      message: "Could not look up 10.5555/kowhai-does-not-exist, 10.5555/kowhai-server-error, 10.5555/kowhai-landing-page",
    });
    if (!result.ok && result.reason === "lookup-failed") {
      expect(result.tried.map((attempt) => attempt.error)).toEqual(["not-found", "bad-response", "bad-response"]);
    }
    expect(http.requests).toHaveLength(maxLookups);
  });

  it("reports a PDF with no identifier and still gives its hash and page count", async () => {
    const http = replayHttp(recordings);
    const result = await identifyPdf(bytes, pagesOf(["A scanned page", "Another page"]), createMetadataLookup(http.get));
    expect(result).toEqual({
      ok: false,
      reason: "no-identifier",
      file: { sha256: pdfSha256(bytes), pageCount: 2 },
      message: "No DOI or arXiv id on the first 2 pages",
    });
    expect(http.requests).toEqual([]);
  });

  it("reports a PDF the page reader cannot open, or one with no pages", async () => {
    const lookup = createMetadataLookup(replayHttp(recordings).get);
    const broken = await identifyPdf(bytes, () => Promise.reject(new Error("password")), lookup);
    expect(broken).toEqual({ ok: false, reason: "unreadable", sha256: pdfSha256(bytes), message: "Could not read the PDF: password" });
    const empty = await identifyPdf(bytes, pagesOf([]), lookup);
    expect(empty).toMatchObject({ ok: false, reason: "unreadable", message: "The PDF has no pages" });
  });

  it("never throws, always gives the file's hash, and looks up at most a few identifiers", async () => {
    const pageText = fc.array(
      fc.oneof(
        fc.string(),
        fc.constantFrom("doi:10.5555/a", "doi:10.5555/b-\nc", "arXiv:1706.03762v2 [cs.CL]", "arXiv:hep-th/9711200", "10.1038/nature14539", "\n"),
      ),
      { maxLength: 12 },
    ).map((parts) => parts.join(" "));
    await fc.assert(
      fc.asyncProperty(fc.array(pageText, { maxLength: 4 }), fc.array(fc.boolean(), { maxLength: 6 }), async (pages, answers) => {
        let calls = 0;
        const answer = (): Promise<LookupResult> => {
          const found = answers[calls] ?? false;
          calls += 1;
          return Promise.resolve(
            found ? { ok: true, paper: { csl: { type: "article", title: "Found" } } } : { ok: false, error: "not-found", message: "none" },
          );
        };
        const lookup: MetadataLookup = { byDoi: answer, byArxivId: answer };
        const result = await identifyPdf(bytes, pagesOf(pages), lookup);
        const sha256 = result.ok || result.reason !== "unreadable" ? result.file.sha256 : result.sha256;
        expect(sha256).toBe(pdfSha256(bytes));
        expect(calls).toBeLessThanOrEqual(maxLookups);
        if (result.ok) {
          expect(result.file.pageCount).toBe(pages.length);
        }
      }),
    );
  });
});
