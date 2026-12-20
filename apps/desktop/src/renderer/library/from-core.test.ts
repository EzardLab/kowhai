import type { Annotation, AnyClaim } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import type { LibraryPaperRecord } from "../../shared/bridge";
import { cslAuthors, cslShortAuthors, cslTags, cslVenue, cslYear, libraryPapers } from "./from-core";

const paper = (id: string, csl: LibraryPaperRecord["csl"], extra: Partial<LibraryPaperRecord> = {}): LibraryPaperRecord => ({
  id,
  csl,
  hasPdf: false,
  ...extra,
});

const annotation = (id: string, paperId: string): Annotation => ({
  id,
  paperId,
  kind: "highlight",
  page: 0,
  rects: [],
  color: "#ffd400",
  comment: "",
  visibility: "team",
  authorId: "m-ezard",
  createdAt: "2026-12-13T09:00:00Z",
  updatedAt: "2026-12-13T09:00:00Z",
  replies: [],
});

const claim = (id: string, paperId: string, state: "pending" | "rejected"): AnyClaim => {
  const fields = { id, paperId, jobId: "j", text: "t", page: 0, quote: { exact: "q", prefix: "", suffix: "" }, proposedAt: "2026-12-13T09:00:00Z" };
  return state === "pending"
    ? { ...fields, state }
    : { ...fields, state, rejectedBy: "m-ezard", rejectedAt: "2026-12-13T09:05:00Z", rejectionReason: "wrong page" };
};

describe("CSL fields", () => {
  it("names authors from family and given names, or a literal name", () => {
    expect(cslAuthors({ type: "article", title: "t", author: [{ family: "Chen", given: "S." }, { literal: "王志遠" }, { family: "Singh" }] })).toBe(
      "S. Chen, 王志遠, Singh",
    );
    expect(cslAuthors({ type: "article", title: "t" })).toBe("作者不明");
    expect(cslAuthors({ type: "article", title: "t", author: "not a list" })).toBe("作者不明");
  });

  it("names the first author by family name and adds 等 when there are more", () => {
    expect(cslShortAuthors({ type: "article", title: "t", author: [{ family: "Chen", given: "S." }, { literal: "王志遠" }] })).toBe("Chen 等");
    expect(cslShortAuthors({ type: "article", title: "t", author: [{ literal: "王志遠" }] })).toBe("王志遠");
    expect(cslShortAuthors({ type: "article", title: "t", author: [{ given: "Plato" }] })).toBe("Plato");
    expect(cslShortAuthors({ type: "article", title: "t", author: [{}, { family: "Singh" }] })).toBe("Singh");
    expect(cslShortAuthors({ type: "article", title: "t" })).toBeUndefined();
    expect(cslShortAuthors({ type: "article", title: "t", author: "not a list" })).toBeUndefined();
  });

  it("reads the venue, the year and the keywords", () => {
    const csl = { type: "article-journal", title: "t", "container-title": "J. Comput. Phys.", issued: { "date-parts": [[2025, 3]] }, keyword: "UQ, ROM" };
    expect(cslVenue(csl)).toBe("J. Comput. Phys.");
    expect(cslYear(csl)).toBe(2025);
    expect(cslTags(csl)).toEqual(["UQ", "ROM"]);
    expect(cslVenue({ type: "article", title: "t" })).toBeUndefined();
    expect(cslYear({ type: "article", title: "t", issued: { "date-parts": [["x"]] } })).toBeUndefined();
    expect(cslTags({ type: "article", title: "t" })).toEqual([]);
  });
});

describe("libraryPapers", () => {
  it("turns core papers into rows with their counts", () => {
    const rows = libraryPapers({
      papers: [
        paper("p1", { type: "article", title: "First" }, { doi: "10.1000/one", hasPdf: true }),
        paper("p2", { type: "article", title: "Second" }, { arxivId: "2409.01234" }),
      ],
      annotations: [annotation("a1", "p1"), annotation("a2", "p1"), annotation("a3", "p2")],
      claims: [claim("c1", "p1", "pending"), claim("c2", "p1", "rejected"), claim("c3", "p2", "pending")],
      collections: [],
    });
    expect(rows).toEqual([
      { id: "p1", title: "First", authors: "作者不明", doi: "10.1000/one", hasPdf: true, tags: [], personCount: 2, agentCount: 1, pendingCount: 1 },
      { id: "p2", title: "Second", authors: "作者不明", venue: "arXiv 2409.01234", hasPdf: false, tags: [], personCount: 1, agentCount: 1, pendingCount: 1 },
    ]);
  });

  it("carries the reading status, leaving unread papers without one", () => {
    const rows = libraryPapers({
      papers: [
        paper("p1", { type: "article", title: "First" }, { reading: "read" }),
        paper("p2", { type: "article", title: "Second" }, { reading: "reading" }),
        paper("p3", { type: "article", title: "Third" }, { reading: "unread" }),
        paper("p4", { type: "article", title: "Fourth" }),
      ],
      annotations: [],
      claims: [],
      collections: [],
    });
    expect(rows.map((row) => row.reading)).toEqual(["read", "reading", undefined, undefined]);
    expect(rows[2]).not.toHaveProperty("reading");
  });
});
