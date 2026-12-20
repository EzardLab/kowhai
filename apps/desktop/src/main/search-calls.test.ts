import { addAnnotation, addPaper, ensureMember, openLibrary, paperNote, proposeClaims, rejectClaim, startJob, verifyClaim, type Library, type Member, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isLibrarySearchResults, isPdfTextSearchResults, searchChannels, type SearchHit } from "../shared/search";
import { noteText, PdfTextIndex, searchLibrary, serveSearch, type PdfTextHost } from "./search-calls";
import type { IpcHandle } from "./library-calls";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;
const other = { id: "other", name: "Other", color: "#2F6FDB" } as const;

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

interface Setup {
  readonly library: Library;
  readonly me: Member;
  readonly twin: string;
  readonly heat: string;
  readonly noPdf: string;
}

function setup(): Setup {
  let id = 0;
  let second = 0;
  const library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 20, 9, 0, (second += 1))).toISOString(),
  });
  const me = valueOf(ensureMember(library, owner));
  valueOf(ensureMember(library, other));
  const twin = valueOf(
    addPaper(library, owner.id, {
      csl: { type: "article-journal", title: "A reduced-order digital twin", author: [{ given: "Ada", family: "Lovelace" }], keyword: "thermal, reactors" },
      doi: "10.1234/twin.5678",
      sha256: "a".repeat(64),
    }),
  ).id;
  const heat = valueOf(addPaper(library, owner.id, { csl: { type: "article-journal", title: "Heat transfer in lead coolant" }, sha256: "b".repeat(64) })).id;
  const noPdf = valueOf(addPaper(library, owner.id, { csl: { type: "article-journal", title: "A reference with no file" } })).id;
  return { library, me, twin, heat, noPdf };
}

function writeNote(library: Library, paperId: string, lines: readonly string[]): void {
  const note = paperNote(library, paperId);
  if (note === undefined) {
    throw new Error("No note");
  }
  note.insert(
    0,
    lines.map((line) => {
      const paragraph = new Y.XmlElement("paragraph");
      const text = new Y.XmlText();
      text.insert(0, line);
      text.format(0, 3, { bold: true });
      paragraph.insert(0, [text]);
      return paragraph;
    }),
  );
}

function kinds(hits: readonly SearchHit[]): readonly string[] {
  return hits.map((hit) => hit.kind);
}

describe("searchLibrary", () => {
  it("finds papers by title, authors, DOI and tags, and says which field matched", () => {
    const { library, me, twin } = setup();
    const by = (query: string) => searchLibrary(library, me.id, query).filter((hit) => hit.kind === "paper");
    expect(by("digital twin")).toEqual([{ kind: "paper", paperId: twin, paperTitle: "A reduced-order digital twin", field: "title", snippet: { before: "A reduced-order ", match: "digital", after: " twin" } }]);
    expect(by("lovelace").map((hit) => hit.kind === "paper" && hit.field)).toEqual(["authors"]);
    expect(by("twin.5678").map((hit) => hit.kind === "paper" && hit.field)).toEqual(["doi"]);
    expect(by("REACTORS").map((hit) => hit.kind === "paper" && hit.field)).toEqual(["tags"]);
    expect(by("lovelace thermal").map((hit) => hit.paperId)).toEqual([twin]);
    expect(by("lovelace coolant")).toEqual([]);
  });

  it("finds highlights by their text and comment, but not another member's private ones", () => {
    const { library, me, twin } = setup();
    const mine = valueOf(addAnnotation(library, owner.id, { paperId: twin, kind: "highlight", page: 3, rects: [[0, 0, 1, 1]], quote: { exact: "the outlet temperature", prefix: "", suffix: "" }, color: "#ffd400", comment: "check against the loop data" }));
    valueOf(addAnnotation(library, other.id, { paperId: twin, kind: "highlight", page: 4, rects: [[0, 0, 1, 1]], quote: { exact: "a private outlet note", prefix: "", suffix: "" }, color: "#ffd400", visibility: "private" }));
    valueOf(addAnnotation(library, other.id, { paperId: twin, kind: "note", page: 5, rects: [[0, 0, 1, 1]], color: "#ffd400", comment: "shared outlet remark" }));
    const hits = searchLibrary(library, me.id, "outlet").filter((hit) => hit.kind === "highlight");
    expect(hits.map((hit) => hit.kind === "highlight" && [hit.annotationId === mine.id, hit.page])).toEqual([
      [true, 3],
      [false, 5],
    ]);
    expect(searchLibrary(library, me.id, "loop data").map((hit) => hit.kind)).toEqual(["highlight"]);
  });

  it("finds a paper's note by the text in it, whatever its formatting", () => {
    const { library, me, heat } = setup();
    writeNote(library, heat, ["Compare with the RELAP model", "Pressure drop looks high"]);
    const hits = searchLibrary(library, me.id, "relap pressure");
    expect(hits).toEqual([{ kind: "note", paperId: heat, paperTitle: "Heat transfer in lead coolant", snippet: { before: "Compare with the ", match: "RELAP", after: " model Pressure drop looks high" } }]);
  });

  it("finds AI claims, marks confirmed and pending ones, and leaves rejected ones out", () => {
    const { library, me, twin } = setup();
    const job = valueOf(startJob(library, owner.id, { kind: "extract-claims", paperIds: [twin] }));
    const [kept, waiting, dropped] = valueOf(
      proposeClaims(library, {
        jobId: job.id,
        paperId: twin,
        claims: [
          { text: "The twin runs in 1.8 s", page: 2, quote: { exact: "a full transient takes 1.8 s", prefix: "", suffix: "" } },
          { text: "The twin matches within 0.4 K", page: 0, quote: { exact: "within 0.4 K", prefix: "", suffix: "" } },
          { text: "The twin replaces protection", page: 1, quote: { exact: "replace protection", prefix: "", suffix: "" } },
        ],
      }),
    );
    if (kept === undefined || waiting === undefined || dropped === undefined) {
      throw new Error("Expected three claims");
    }
    valueOf(verifyClaim(library, kept, me));
    valueOf(rejectClaim(library, dropped, me, "wrong"));
    const hits = searchLibrary(library, me.id, "the twin").filter((hit) => hit.kind === "claim");
    expect(hits.map((hit) => hit.kind === "claim" && [hit.claimId, hit.page, hit.confirmed])).toEqual([
      [kept.id, 2, true],
      [waiting.id, 0, false],
    ]);
    expect(kinds(searchLibrary(library, me.id, "transient"))).toEqual(["claim"]);
  });

  it("finds nothing for a blank query and keeps each kind to the limit", () => {
    const { library, me } = setup();
    expect(searchLibrary(library, me.id, "   ")).toEqual([]);
    expect(searchLibrary(library, me.id, "a", 2).filter((hit) => hit.kind === "paper")).toHaveLength(2);
  });
});

describe("noteText", () => {
  it("joins the note's blocks with line breaks and drops formatting", () => {
    const { library, heat } = setup();
    writeNote(library, heat, ["One", "Two"]);
    const note = paperNote(library, heat);
    expect(note === undefined ? "" : noteText(note)).toBe("One\nTwo\n");
  });
});

function pdfHost(library: Library, files: ReadonlyMap<string, Uint8Array>): PdfTextHost & { readonly reads: string[] } {
  const reads: string[] = [];
  return {
    library,
    reads,
    readPaperFile: (sha256) => {
      reads.push(sha256);
      return Promise.resolve(files.get(sha256));
    },
  };
}

const twinBytes = new Uint8Array([1]);
const heatBytes = new Uint8Array([2]);

function readPages(bytes: Uint8Array): Promise<readonly string[]> {
  if (bytes === twinBytes) {
    return Promise.resolve(["Page one opens the paper.", "The outlet temperature rose by 0.4 K.", "Outlet again on page three."]);
  }
  return Promise.reject(new Error("password"));
}

describe("PdfTextIndex", () => {
  it("finds the pages of stored PDFs that hold every word, and counts the papers it could not read", async () => {
    const { library, twin } = setup();
    const host = pdfHost(library, new Map([["a".repeat(64), twinBytes], ["b".repeat(64), heatBytes]]));
    const index = new PdfTextIndex(host, readPages);
    const results = await index.search("outlet temperature");
    expect(results).toEqual({
      query: "outlet temperature",
      searched: 1,
      skipped: 1,
      hits: [{ kind: "pdf-text", paperId: twin, paperTitle: "A reduced-order digital twin", page: 1, snippet: { before: "The ", match: "outlet", after: " temperature rose by 0.4 K." } }],
    });
    const again = await index.search("outlet");
    expect(again.hits.map((hit) => hit.kind === "pdf-text" && hit.page)).toEqual([1, 2]);
  });

  it("reads each PDF once and keeps its text, but tries again for a PDF that was not on this computer", async () => {
    const { library } = setup();
    const files = new Map<string, Uint8Array>();
    const host = pdfHost(library, files);
    const index = new PdfTextIndex(host, readPages);
    expect((await index.search("outlet")).skipped).toBe(2);
    files.set("a".repeat(64), twinBytes);
    expect((await index.search("outlet")).hits).toHaveLength(2);
    await index.search("page");
    expect(host.reads.filter((sha) => sha === "a".repeat(64))).toHaveLength(2);
  });

  it("keeps the hits per paper and in all to the limits", async () => {
    const { library } = setup();
    const host = pdfHost(library, new Map([["a".repeat(64), twinBytes]]));
    const index = new PdfTextIndex(host, readPages, { perPaper: 1, total: 10 });
    expect((await index.search("o")).hits).toHaveLength(1);
  });
});

describe("serveSearch", () => {
  it("answers both search channels with checked results and refuses a blank query", async () => {
    const { library, me } = setup();
    const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
    const ipc: IpcHandle = {
      handle: (channel, listener) => {
        handlers.set(channel, listener);
      },
    };
    serveSearch(ipc, { library, owner: () => me, readPaperFile: () => Promise.resolve(undefined) }, readPages);
    const libraryCall = handlers.get(searchChannels.library);
    const pdfCall = handlers.get(searchChannels.pdfText);
    if (libraryCall === undefined || pdfCall === undefined) {
      throw new Error("Search channels were not served");
    }
    const found: unknown = await libraryCall(null, "lead coolant");
    expect(isLibrarySearchResults(found)).toBe(true);
    const pdf: unknown = await pdfCall(null, "outlet");
    expect(isPdfTextSearchResults(pdf)).toBe(true);
    expect(() => libraryCall(null, "  ")).toThrow(TypeError);
  });
});
