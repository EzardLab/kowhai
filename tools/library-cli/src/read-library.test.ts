import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addAnnotation,
  addPaper,
  addToPaperCollection,
  createComparison,
  createPaperCollection,
  ensureMember,
  openLibrary,
  paperNote,
  proposeClaims,
  proposeComparisonCells,
  proposeSummary,
  rejectSummary,
  startJob,
  verifyClaim,
  verifyComparisonCell,
  verifySummary,
  type Result,
} from "@kowhai/core";
import { encodeDeviceFile, LocalPaperFiles } from "@kowhai/sync";
import { beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { readPdfText } from "./pdf-text.ts";
import { parseReadArgs } from "./read-args.ts";
import { readLibrary } from "./read-library.ts";

const pdfPath = join(import.meta.dirname, "../../../apps/desktop/e2e/fixtures/sample-paper.pdf");
const escape = String.fromCharCode(27);
let dataFolder = "";
let saved: Uint8Array;

function must<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

beforeAll(async () => {
  dataFolder = await mkdtemp(join(tmpdir(), "kowhai-read-"));
  const sha256 = await new LocalPaperFiles(join(dataFolder, "papers")).write(new Uint8Array(await readFile(pdfPath)));
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-17T00:00:00.000Z", newId: () => `id${String((next += 1)).padStart(4, "0")}` });
  const owner = must(ensureMember(library, { id: "owner", name: "Ezard", color: "#F2B705" }));
  const other = must(ensureMember(library, { id: "other", name: "Mei", color: "#1F3B2D" })).id;
  const loop = must(
    addPaper(library, owner.id, {
      csl: { type: "article-journal", title: `Thermal striping${escape}[2J in a sodium loop`, author: [{ family: "Rivera", given: "Ana" }], issued: { "date-parts": [[2021]] }, "container-title": "Annals of Tests", abstract: "We measure 溫度波動." },
      doi: "10.5555/Loop.1",
      sha256,
    }),
  );
  const graph = must(addPaper(library, owner.id, { csl: { type: "article-journal", title: "Graph networks" }, arxivId: "2101.00001v2" }));
  const parent = must(createPaperCollection(library, owner.id, "Hydraulics"));
  const child = must(createPaperCollection(library, owner.id, "Striping", parent.id));
  must(addToPaperCollection(library, child.id, [loop.id]));
  const highlight = { paperId: loop.id, kind: "highlight" as const, rects: [], color: "#F2B705" };
  must(addAnnotation(library, owner.id, { ...highlight, page: 1, quote: { exact: "second\npage words", prefix: "", suffix: "" }, comment: "check this", visibility: "private" }));
  must(addAnnotation(library, owner.id, { ...highlight, page: 0, comment: "", visibility: "team" }));
  must(addAnnotation(library, other, { ...highlight, page: 0, comment: "Mei's secret", visibility: "private" }));
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText("Ask about the sensors.")]);
  paperNote(library, loop.id)?.insert(0, [paragraph]);
  const job = must(startJob(library, owner.id, { kind: "extract-claims", paperIds: [loop.id] }));
  const quote = { exact: "read this sentence together", prefix: "", suffix: "" };
  const claims = must(proposeClaims(library, { jobId: job.id, paperId: loop.id, claims: [{ text: "First claim", page: 0, quote }, { text: "Second claim", page: 0, quote }] }));
  const [first] = claims;
  if (first !== undefined) {
    must(verifyClaim(library, first, owner));
  }
  const summaryJob = must(startJob(library, owner.id, { kind: "summarize", paperIds: [loop.id] }));
  const refused = must(proposeSummary(library, { jobId: summaryJob.id, paperId: loop.id, text: "An early summary." }));
  must(rejectSummary(library, refused, owner, "too vague"));
  const kept = must(proposeSummary(library, { jobId: summaryJob.id, paperId: loop.id, text: "The agent's summary." }));
  must(verifySummary(library, kept, owner, { text: "The loop's temperature swings, measured." }));
  must(proposeSummary(library, { jobId: summaryJob.id, paperId: loop.id, text: "A newer summary waits." }));
  const table = must(createComparison(library, owner.id, { name: "Loop studies", paperIds: [loop.id, graph.id], questions: ["Which fluid?", "Which sensors?"] }));
  const [fluid, sensors] = table.questions;
  if (fluid !== undefined && sensors !== undefined) {
    const compareJob = must(startJob(library, owner.id, { kind: "compare", paperIds: [loop.id], topic: table.name }));
    const cells = must(
      proposeComparisonCells(library, {
        jobId: compareJob.id,
        comparisonId: table.id,
        cells: [
          { paperId: loop.id, questionId: fluid.id, text: "Sodium", page: 0, quote: { exact: "a sodium loop", prefix: "", suffix: "" }, quoteCheck: "matched" },
          { paperId: loop.id, questionId: sensors.id, text: "Thermocouples", page: 1, quote: { exact: "thermocouples along the wall", prefix: "", suffix: "" }, quoteCheck: "matched" },
        ],
      }),
    );
    const [answered] = cells;
    if (answered !== undefined) {
      must(verifyComparisonCell(library, answered, owner));
    }
  }
  saved = encodeDeviceFile(Y.encodeStateAsUpdate(doc));
  await writeFile(join(dataFolder, "library.kowhai"), saved);
});

async function run(...args: string[]): Promise<{ readonly ok: boolean; readonly text: string }> {
  const parsed = parseReadArgs(args);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  return readLibrary(parsed.command, { dataFolder, readPdf: readPdfText });
}

describe("papers", () => {
  it("lists every paper with what identifies it", async () => {
    const { text } = await run("papers");
    expect(text).toContain("2 papers in the library.");
    expect(text).toContain("Ana Rivera · Annals of Tests · 2021 · doi:10.5555/Loop.1 · PDF");
    expect(text).toContain("arXiv:2101.00001v2 · no PDF");
  });

  it("needs every word, in any case, and looks in the abstract and authors too", async () => {
    expect((await run("papers", "SODIUM", "rivera", "溫度")).text).toContain("1 of 2 papers");
    expect((await run("papers", "sodium", "graph")).text).toContain("0 of 2 papers");
  });

  it("finds papers in a folder's subfolders and says when a folder is missing", async () => {
    expect((await run("papers", "--folder", "hydraulics")).text).toContain("1 papers in hydraulics");
    expect((await run("papers", "--folder", "Hydraulics / Striping")).text).toContain("Thermal striping");
    expect(await run("papers", "--folder", "Nope")).toMatchObject({ ok: false });
  });

  it("says when there are more than it shows", async () => {
    expect((await run("papers", "--limit", "1")).text).toContain("Showing the first 1.");
  });

  it("never passes on control characters from stored text", async () => {
    expect((await run("papers")).text).not.toContain(escape);
  });
});

describe("one paper", () => {
  it("is found by the start of its id, its DOI in any form, or its arXiv id without a version", async () => {
    const id = /^(id\d+) {2}Thermal/mu.exec((await run("papers")).text)?.[1] ?? "";
    for (const name of [id, "10.5555/loop.1", "https://doi.org/10.5555/LOOP.1"]) {
      expect((await run("paper", name)).text).toContain("title: Thermal striping");
    }
    expect((await run("paper", "arXiv:2101.00001")).text).toContain("title: Graph networks");
  });

  it("asks again when an id start fits several papers or none", async () => {
    expect(await run("paper", "id00")).toMatchObject({ ok: false });
    expect((await run("paper", "id00")).text).toContain("fits 2 papers");
    expect((await run("paper", "zzzz")).text).toContain("No paper zzzz");
  });

  it("shows its folders, abstract and what is written on it", async () => {
    const { text } = await run("paper", "10.5555/loop.1");
    expect(text).toContain("folders: Hydraulics / Striping");
    expect(text).toContain("2 annotations, 2 claims, a note");
    expect(text).toContain("We measure 溫度波動.");
  });

  it("lists the owner's annotations in page order, counted from 1, without other people's private ones", async () => {
    const { text } = await run("annotations", "10.5555/loop.1");
    expect(text.indexOf("page 1, highlight by Ezard")).toBeLessThan(text.indexOf("page 2, highlight by Ezard"));
    expect(text).toContain("quote: second page words\n  comment: check this");
    expect(text).not.toContain("secret");
  });

  it("gives the note, or says there is none", async () => {
    expect((await run("note", "10.5555/loop.1")).text).toBe("Ask about the sensors.");
    expect((await run("note", "2101.00001")).text).toBe("No note on this paper.");
  });

  it("says which claims a person confirmed", async () => {
    const { text } = await run("claims", "10.5555/loop.1");
    expect(text).toContain("page 1, confirmed by a person\n  claim: First claim");
    expect(text).toContain("page 1, waiting for a person to confirm\n  claim: Second claim");
  });
});

describe("summary", () => {
  it("gives the confirmed summary first, then what waits and what a person rejected", async () => {
    const { text } = await run("summary", "10.5555/loop.1");
    expect(text.split("\n\n")).toEqual([
      "3 summaries on Thermal striping[2J in a sodium loop",
      "confirmed by a person, who edited it\n  The loop's temperature swings, measured.",
      "waiting for a person to confirm\n  A newer summary waits.",
      "rejected by a person: too vague\n  An early summary.",
    ]);
  });

  it("says when a paper has none", async () => {
    expect((await run("summary", "2101.00001")).text).toBe("No summary of this paper yet. kowhai-library summarize <paper> asks for one.");
  });
});

describe("comparison tables", () => {
  it("lists the tables with how many answers wait for a person", async () => {
    const { text } = await run("comparisons");
    expect(text).toMatch(/^\S+ {2}Loop studies {2}\(2 papers, 2 questions, 1 answers waiting for a person\)$/u);
  });

  it("shows each paper's confirmed and waiting answers, and which paper AI cannot fill", async () => {
    const { ok, text } = await run("comparison", "loop studies");
    expect(ok).toBe(true);
    const lines = text.split("\n");
    expect(lines.slice(0, 3)).toEqual(["Loop studies: 2 papers, 2 questions", "Q1. Which fluid?", "Q2. Which sensors?"]);
    expect(text).toContain("  Q1: Sodium (page 1, confirmed by a person)");
    expect(text).toContain("  Q2: no confirmed answer\n    waiting for a person: Thermocouples (page 2, quote: thermocouples along the wall)");
    expect(text).toMatch(/ {2}Graph networks \(no PDF, so AI cannot fill it\)\n {2}Q1: no confirmed answer\n {2}Q2: no confirmed answer$/u);
  });

  it("says when no table fits", async () => {
    expect(await run("comparison", "Wind")).toEqual({ ok: false, text: "No comparison table Wind. `comparisons` lists them." });
  });
});

describe("text", () => {
  it("reads the PDF with page marks", async () => {
    const { text } = await run("text", "10.5555/loop.1");
    expect(text).toMatch(/^Pages 1-\d+ of \d+\./u);
    expect(text).toContain("--- page 1 ---\nKowhai sample paper");
  });

  it("finds words with their page, in any case", async () => {
    expect((await run("text", "10.5555/loop.1", "--find", "AGENTS read")).text).toContain("page 1: Kowhai sample paper People and agents read this sentence together.");
    expect((await run("text", "10.5555/loop.1", "--find", "unicorn")).text).toContain("0 places");
  });

  it("stops at the size limit and says how to go on", async () => {
    const readPdf = () => Promise.resolve({ ok: true, pages: ["a".repeat(60), "b".repeat(60), "c"] } as const);
    const output = await readLibrary({ kind: "text", paper: "10.5555/loop.1" }, { dataFolder, readPdf, maxCharacters: 100 });
    expect(output.text).toContain("Pages 1-1 of 3. For the next ones use --pages 2-3.");
    expect(output.text).not.toContain("b");
  });

  it("finds words that a line break splits, once", async () => {
    const readPdf = () => Promise.resolve({ ok: true, pages: ["one heat\nflux two\nthree"] } as const);
    const output = await readLibrary({ kind: "text", paper: "10.5555/loop.1", find: "heat flux" }, { dataFolder, readPdf });
    expect(output.text).toContain("1 place with");
  });

  it("says why there is no text", async () => {
    expect((await run("text", "2101.00001")).text).toContain("no PDF in the library");
    expect((await run("text", "10.5555/loop.1", "--pages", "900")).text).toContain("has only");
    const scan = await readLibrary({ kind: "text", paper: "10.5555/loop.1" }, { dataFolder, readPdf: () => Promise.resolve({ ok: true, pages: ["", " "] }) });
    expect(scan.text).toContain("probably a scan");
  });
});

it("leaves the library file as it was, and says when there is none", async () => {
  expect(new Uint8Array(await readFile(join(dataFolder, "library.kowhai")))).toEqual(saved);
  const empty = await mkdtemp(join(tmpdir(), "kowhai-read-empty-"));
  expect((await readLibrary({ kind: "folders" }, { dataFolder: empty, readPdf: readPdfText })).text).toContain("No library at");
});
