import { join } from "node:path";
import { runFindPapersJob, type FindPapersJobInput, type FindPapersResult } from "@kowhai/agent-runner";
import { addPaper, ensureMember, listJobs, openLibrary, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isCandidateList, isFindPapersReport } from "../shared/find-papers";
import { parseRelatedPaperId, relatedPapersChannel } from "../shared/related-papers";
import { findPapersLookup, FindPapersService, listCandidates, lookupRecordingsEnv, type FindPapersHost } from "./find-papers-calls";
import { relatedPapersCall, relatedSeed, type RelatedHost } from "./related-papers-calls";

const recordings = join(import.meta.dirname, "../../e2e/fixtures/find-papers-lookup.json");
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;
const pdfSha = "a".repeat(64);
const otherSha = "b".repeat(64);

const found: FindPapersResult = {
  ok: true,
  papers: [
    { title: "A reduced-order digital twin of a heated test loop", doi: "10.5555/kowhai.synthetic.1", reason: "Later work that builds a twin on these checks." },
    { title: "Sensor validation for reactor monitoring", doi: "10.5555/kowhai.synthetic.3", reason: "The paper itself." },
  ],
  run: { ok: true, text: "", structured: undefined, sessionId: "session-1", numTurns: 6, durationMs: 1, costUsd: undefined, claudePath: "claude" },
};

interface Setup {
  readonly host: RelatedHost & FindPapersHost;
  readonly withAbstract: string;
  readonly withPdf: string;
  readonly bare: string;
}

function setup(files: ReadonlyMap<string, Uint8Array> = new Map()): Setup {
  let id = 0;
  let second = 0;
  const library: Library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 20, 9, 0, (second += 1))).toISOString(),
  });
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const add = (input: Parameters<typeof addPaper>[2]): string => {
    const paper = addPaper(library, owner.id, input);
    if (!paper.ok) {
      throw new Error(paper.message);
    }
    return paper.value.id;
  };
  const withAbstract = add({
    csl: {
      type: "article-journal",
      title: "Sensor validation for reactor monitoring",
      author: [{ family: "Lindqvist", given: "Erik" }, { literal: "CERN" }],
      issued: { "date-parts": [[2023]] },
      abstract: "We check sensors against a model.",
    },
    doi: "10.5555/kowhai.synthetic.3",
    sha256: otherSha,
  });
  const withPdf = add({ csl: { type: "article-journal", title: "A paper with only a PDF" }, sha256: pdfSha });
  const bare = add({ csl: { type: "article-journal", title: "A paper with nothing else" }, arxivId: "2405.00001" });
  return {
    host: { library, owner: () => member.value, readPaperFile: (sha256) => Promise.resolve(files.get(sha256)) },
    withAbstract,
    withPdf,
    bare,
  };
}

const readPages = (bytes: Uint8Array): Promise<readonly string[]> => Promise.resolve([`first page of ${String(bytes.length)} bytes`, "second page"]);

describe("relatedSeed", () => {
  it("uses the paper's details and its abstract", async () => {
    const { host, withAbstract } = setup(new Map([[otherSha, new Uint8Array(3)]]));
    expect(await relatedSeed(host, withAbstract, readPages)).toEqual({
      paperId: withAbstract,
      title: "Sensor validation for reactor monitoring",
      authors: ["Erik Lindqvist", "CERN"],
      year: "2023",
      doi: "10.5555/kowhai.synthetic.3",
      text: "We check sensors against a model.",
    });
  });

  it("falls back to the first page of the stored PDF", async () => {
    const { host, withPdf } = setup(new Map([[pdfSha, new Uint8Array(3)]]));
    expect(await relatedSeed(host, withPdf, readPages)).toEqual({ paperId: withPdf, title: "A paper with only a PDF", authors: [], text: "first page of 3 bytes" });
  });

  it("goes without text when the PDF is not on this computer or cannot be read", async () => {
    const { host, withPdf, bare } = setup();
    expect(await relatedSeed(host, withPdf, readPages)).toEqual({ paperId: withPdf, title: "A paper with only a PDF", authors: [] });
    expect(await relatedSeed(host, bare, readPages)).toEqual({ paperId: bare, title: "A paper with nothing else", authors: [], arxivId: "2405.00001" });
    const broken = setup(new Map([[pdfSha, new Uint8Array(3)]]));
    expect(await relatedSeed(broken.host, broken.withPdf, () => Promise.reject(new Error("password")))).toEqual({ paperId: broken.withPdf, title: "A paper with only a PDF", authors: [] });
  });

  it("knows nothing of a paper that is not in the library", async () => {
    const { host } = setup();
    expect(await relatedSeed(host, "missing", readPages)).toBeUndefined();
  });
});

function service(host: Setup["host"], seen: FindPapersJobInput[]): FindPapersService {
  return new FindPapersService(host, {
    lookup: findPapersLookup({ [lookupRecordingsEnv]: recordings }),
    env: {},
    run: (library, input) => {
      seen.push(input);
      return runFindPapersJob(library, { ...input, find: () => Promise.resolve(found) });
    },
  });
}

describe("finding papers related to one paper", () => {
  it("runs a find-papers job tied to the paper and names the paper on what it found", async () => {
    const { host, withAbstract } = setup();
    const seen: FindPapersJobInput[] = [];
    const call = relatedPapersCall(service(host, seen), readPages);
    const report = await call.run(host, withAbstract);
    expect(isFindPapersReport(report)).toBe(true);
    expect(report).toMatchObject({ ok: true, found: [{ outcome: "proposed" }, { outcome: "in-library" }] });
    expect(seen[0]).toMatchObject({ topic: "相關論文：Sensor validation for reactor monitoring", paperIds: [withAbstract], requestedBy: "owner" });
    expect(seen[0]?.promptFor?.(10)).toContain("We check sensors against a model.");
    expect(listJobs(host.library)[0]).toMatchObject({ kind: "find-papers", paperIds: [withAbstract], outcome: "succeeded" });
    const listed = listCandidates(host.library);
    expect(isCandidateList(listed)).toBe(true);
    expect(listed).toMatchObject([{ title: "A reduced-order digital twin of a heated test loop", state: "pending", source: "Sensor validation for reactor monitoring" }]);
    expect(listed[0]?.inLibrary).toBeUndefined();
  });

  it("answers plainly for a paper that is not in the library", async () => {
    const { host } = setup();
    const seen: FindPapersJobInput[] = [];
    expect(await relatedPapersCall(service(host, seen), readPages).run(host, "missing")).toEqual({ ok: false, reason: "unknown", message: "書庫裡沒有這篇論文。" });
    expect(seen).toEqual([]);
  });

  it("parses only a paper id", () => {
    expect(relatedPapersCall(service(setup().host, []), readPages).channel).toBe(relatedPapersChannel);
    expect(parseRelatedPaperId("p1")).toBe("p1");
    expect(parseRelatedPaperId("")).toBeUndefined();
    expect(parseRelatedPaperId(3)).toBeUndefined();
  });
});

describe("candidateMarks", () => {
  it("marks a pending candidate whose paper is already in the library, matched by title and year when ids differ", async () => {
    const { host, withAbstract } = setup();
    await relatedPapersCall(service(host, []), readPages).run(host, withAbstract);
    const added = addPaper(host.library, owner.id, {
      csl: { type: "article-journal", title: "A Reduced-Order Digital Twin of a Heated Test Loop", issued: { "date-parts": [[2025]] } },
    });
    expect(added.ok).toBe(true);
    const listed = listCandidates(host.library);
    expect(listed[0]).toMatchObject({ state: "pending", inLibrary: true, source: "Sensor validation for reactor monitoring" });
  });

  it("leaves candidates from a topic search without a source", async () => {
    const { host } = setup();
    await service(host, []).start("loop twins");
    const listed = listCandidates(host.library);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.source).toBeUndefined();
  });
});
