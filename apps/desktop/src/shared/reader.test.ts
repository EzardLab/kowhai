import { describe, expect, it } from "vitest";
import { parseAddRequest, parseChange, parsePaper, parsePaperRequest, parseRecord, parseUpdateRequest } from "./reader";

const draft = { kind: "underline", page: 2, rects: [[1, 2, 3, 4]], quote: { exact: "x", prefix: "", suffix: "y" }, color: "#ffd400", comment: "" };
const record = { ...draft, id: "a1", authorId: "owner", createdAt: "t1", updatedAt: "t2" };

describe("reader bridge shapes", () => {
  it("accepts well-formed requests and results", () => {
    const content = new Uint8Array([37, 80, 68, 70]);
    expect(parsePaperRequest({ sha256: "0".repeat(64), fileName: "a.pdf", content })).toEqual({ sha256: "0".repeat(64), fileName: "a.pdf", content });
    expect(parseAddRequest({ paperId: "p", draft })).toEqual({ paperId: "p", draft });
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, quote: undefined } })).toEqual({ paperId: "p", draft: { ...draft, quote: undefined } });
    expect(parseUpdateRequest({ id: "a1", change: { color: "#5fb236" } })).toEqual({ id: "a1", change: { color: "#5fb236" } });
    expect(parseRecord(record)).toEqual(record);
    const paper = { paperId: "p", title: "T", viewerId: "owner", members: [{ id: "owner", name: "Owner" }], annotations: [record] };
    expect(parsePaper(paper)).toEqual(paper);
  });

  it("carries text box and ink shapes", () => {
    const text = { kind: "text", page: 0, rects: [[1, 2, 3, 4]], fontSize: 18, rotation: 90, color: "#2ea8e5", comment: "boxed" };
    const ink = { kind: "ink", page: 1, rects: [[0, 1, 4, 5]], ink: { width: 2, paths: [[1, 2, 3, 4]] }, color: "#ff6666", comment: "" };
    expect(parseAddRequest({ paperId: "p", draft: text })).toEqual({ paperId: "p", draft: text });
    expect(parseAddRequest({ paperId: "p", draft: ink })).toEqual({ paperId: "p", draft: ink });
    expect(parseRecord({ ...ink, id: "a2", authorId: "owner", createdAt: "t1", updatedAt: "t2" })).toMatchObject({ ink: ink.ink });
  });

  it("drops fields that are not part of the shape", () => {
    expect(parseRecord({ ...record, visibility: "team", replies: [] })).toEqual(record);
    expect(parseChange({ color: "#5fb236", visibility: "private" })).toEqual({ color: "#5fb236" });
  });

  it("refuses malformed input", () => {
    expect(parsePaperRequest({ sha256: "ABC", fileName: "a.pdf", content: new Uint8Array([1]) })).toBeUndefined();
    expect(parsePaperRequest({ sha256: "0".repeat(64), fileName: "a.pdf" })).toBeUndefined();
    expect(parsePaperRequest({ sha256: "0".repeat(64), fileName: "a.pdf", content: new Uint8Array() })).toBeUndefined();
    expect(parsePaperRequest({ sha256: "0".repeat(64), fileName: "a.pdf", content: [37, 80] })).toBeUndefined();
    expect(parsePaperRequest({ sha256: "0".repeat(64), fileName: "" })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, kind: "scribble" } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, kind: "ink", ink: { width: 2, paths: [[1, 2, 3]] } } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, kind: "ink", ink: { width: 0, paths: [[1, 2]] } } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, kind: "text", fontSize: -1 } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, kind: "text", rotation: "90" } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, page: -1 } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, rects: [[1, 2, 3]] } })).toBeUndefined();
    expect(parseAddRequest({ paperId: "p", draft: { ...draft, quote: { exact: "", prefix: "", suffix: "" } } })).toBeUndefined();
    expect(parseUpdateRequest({ id: "a1", change: { kind: "scribble" } })).toBeUndefined();
    expect(parseRecord({ ...record, id: "" })).toBeUndefined();
    expect(parsePaper({ paperId: "p", title: "T", viewerId: "o", members: [], annotations: [{}] })).toBeUndefined();
    expect(parsePaper(null)).toBeUndefined();
  });
});
