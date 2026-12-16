import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createMetadataLookup, cslAccept, doiUrl } from "./lookup";
import { doiOrgRecording, replayHttp } from "./testing";

const recordings = ["nature14539", "arxiv-1706.03762", "arxiv-hep-th-9711200", "missing", "landing-page", "server-error"].map(doiOrgRecording);

describe("createMetadataLookup", () => {
  it("reads a Crossref record by DOI and drops what CSL does not define", async () => {
    const http = replayHttp(recordings);
    const result = await createMetadataLookup(http.get).byDoi("https://doi.org/10.1038/NATURE14539");
    expect(http.requests).toEqual([{ url: "https://doi.org/10.1038/nature14539", headers: { accept: cslAccept } }]);
    expect(result).toEqual({
      ok: true,
      paper: {
        doi: "10.1038/nature14539",
        csl: {
          type: "article-journal",
          title: "Deep learning",
          DOI: "10.1038/nature14539",
          URL: "https://doi.org/10.1038/nature14539",
          ISSN: "0028-0836, 1476-4687",
          "container-title": "Nature",
          "container-title-short": "Nature",
          author: [
            { given: "Yann", family: "LeCun" },
            { given: "Yoshua", family: "Bengio" },
            { given: "Geoffrey", family: "Hinton" },
          ],
          issued: { "date-parts": [[2015, 5, 27]] },
          issue: "7553",
          language: "en",
          page: "436-444",
          publisher: "Springer Science and Business Media LLC",
          source: "Crossref",
          volume: "521",
        },
      },
    });
  });

  it("reads an arXiv paper through its DataCite DOI", async () => {
    const lookup = createMetadataLookup(replayHttp(recordings).get);
    const transformer = await lookup.byArxivId("arXiv:1706.03762v7");
    const maldacena = await lookup.byArxivId("hep-th/9711200");
    expect(transformer).toMatchObject({
      ok: true,
      paper: { arxivId: "1706.03762", doi: "10.48550/arxiv.1706.03762", csl: { type: "article", title: "Attention Is All You Need", publisher: "arXiv", version: "7" } },
    });
    expect(transformer.ok && transformer.paper.csl["author"]).toHaveLength(8);
    expect(transformer.ok && transformer.paper.csl).not.toHaveProperty("categories");
    expect(maldacena).toMatchObject({ ok: true, paper: { arxivId: "hep-th/9711200", csl: { author: [{ family: "Maldacena", given: "Juan M." }] } } });
  });

  it("tells a missing DOI, a page without CSL, a server error and a network failure apart", async () => {
    const lookup = createMetadataLookup(replayHttp(recordings).get);
    expect(await lookup.byDoi("10.5555/kowhai-does-not-exist")).toMatchObject({ ok: false, error: "not-found" });
    expect(await lookup.byDoi("10.5555/kowhai-landing-page")).toMatchObject({ ok: false, error: "bad-response" });
    expect(await lookup.byDoi("10.5555/kowhai-server-error")).toMatchObject({ ok: false, error: "bad-response", message: "doi.org answered 503 for 10.5555/kowhai-server-error" });
    expect(await lookup.byDoi("10.5555/not-recorded")).toMatchObject({ ok: false, error: "network" });
    expect(await lookup.byDoi("nature")).toMatchObject({ ok: false, error: "invalid-id" });
    expect(await lookup.byArxivId("9999")).toMatchObject({ ok: false, error: "invalid-id" });
  });

  it("never throws, whatever doi.org sends", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 100, max: 599 }), fc.constantFrom("application/json", "text/html", ""), fc.oneof(fc.string(), fc.json()), async (status, contentType, body) => {
        const lookup = createMetadataLookup(() => Promise.resolve({ status, contentType, body }));
        const result = await lookup.byDoi("10.5555/x");
        if (result.ok) {
          expect(result.paper.csl.title).not.toBe("");
        }
      }),
    );
  });

  it("keeps the slashes of a DOI in its URL", () => {
    expect(doiUrl("10.1016/s0140-6736(20)30183-5")).toBe("https://doi.org/10.1016/s0140-6736(20)30183-5");
    expect(doiUrl("10.5555/a b#c")).toBe("https://doi.org/10.5555/a%20b%23c");
  });
});
