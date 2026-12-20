import { describe, expect, it } from "vitest";
import { maxMessageCharacters, maxPageCharacters, maxReplyPages, maxTextCharacters } from "../pdf-worker-protocol";
import { parsePdfWorkerReply, parsePdfWorkerRequest } from "./pdf-worker-messages";

describe("parsePdfWorkerRequest", () => {
  it("reads a request", () => {
    const bytes = new Uint8Array([1]);
    expect(parsePdfWorkerRequest({ id: 3, task: "pages", bytes })).toEqual({ id: 3, task: "pages", bytes });
    expect(parsePdfWorkerRequest({ id: 4, task: "metadata", bytes })).toEqual({ id: 4, task: "metadata", bytes });
  });

  it.each([undefined, null, "pages", { id: 1, task: "pages", bytes: [1] }, { id: -1, task: "count", bytes: new Uint8Array() }, { id: 1, task: "render", bytes: new Uint8Array() }])(
    "refuses %j",
    (value) => {
      expect(parsePdfWorkerRequest(value)).toBeUndefined();
    },
  );
});

describe("parsePdfWorkerReply", () => {
  it("reads page texts", () => {
    expect(parsePdfWorkerReply({ id: 1, answer: { task: "pages", ok: true, pages: ["a", "b"] } }, "pages")).toEqual({
      id: 1,
      answer: { task: "pages", ok: true, pages: ["a", "b"] },
    });
  });

  it("reads a page count, or none for a locked PDF", () => {
    expect(parsePdfWorkerReply({ id: 2, answer: { task: "count", ok: true, pages: 4 } }, "count")?.answer).toEqual({ task: "count", ok: true, pages: 4 });
    expect(parsePdfWorkerReply({ id: 2, answer: { task: "count", ok: true } }, "count")?.answer).toEqual({ task: "count", ok: true, pages: undefined });
  });

  it("reads page texts with the metadata stored in the PDF", () => {
    const answer = { task: "metadata", ok: true, pages: ["a"], metadata: { titles: ["Deep learning"], makers: ["pdfTeX"] } };
    expect(parsePdfWorkerReply({ id: 4, answer }, "metadata")).toEqual({ id: 4, answer });
  });

  it.each([
    { task: "metadata", ok: true, pages: ["a"] },
    { task: "metadata", ok: true, pages: ["a"], metadata: { titles: "Deep learning", makers: [] } },
    { task: "metadata", ok: true, pages: ["a"], metadata: { titles: [1], makers: [] } },
    { task: "metadata", ok: true, pages: ["a"], metadata: { titles: ["a", "b", "c", "d", "e"], makers: [] } },
    { task: "metadata", ok: true, pages: ["a"], metadata: { titles: ["x".repeat(1001)], makers: [] } },
    { task: "metadata", ok: true, pages: "a", metadata: { titles: [], makers: [] } },
    { task: "pages", ok: true, pages: ["a"] },
  ])("refuses a metadata answer it cannot trust: %j", (answer) => {
    expect(parsePdfWorkerReply({ id: 4, answer }, "metadata")).toBeUndefined();
  });

  it("reads the errors a worker may report", () => {
    expect(parsePdfWorkerReply({ id: 1, answer: { ok: false, error: { kind: "too-many-pages", pages: 3, limit: 2 } } }, "pages")?.answer).toEqual({
      ok: false,
      error: { kind: "too-many-pages", pages: 3, limit: 2 },
    });
    expect(parsePdfWorkerReply({ id: 1, answer: { ok: false, error: { kind: "unreadable", message: "bad" } } }, "pages")?.answer).toEqual({
      ok: false,
      error: { kind: "unreadable", message: "bad" },
    });
  });

  it.each([
    { id: 1, answer: { task: "count", ok: true, pages: 4 } },
    { id: 1, answer: { task: "pages", ok: true, pages: [1] } },
    { id: 1, answer: { task: "pages", ok: true, pages: "page" } },
    { id: 1, answer: { ok: false, error: { kind: "timed-out", seconds: 1 } } },
    { id: 1, answer: { ok: false, error: { kind: "unreadable" } } },
    { id: "1", answer: { task: "pages", ok: true, pages: [] } },
    "reply",
  ])("refuses a reply it did not ask for: %j", (value) => {
    expect(parsePdfWorkerReply(value, "pages")).toBeUndefined();
  });

  it("turns a page with too much text into a typed error", () => {
    const page = "x".repeat(maxPageCharacters + 1);
    expect(parsePdfWorkerReply({ id: 1, answer: { task: "pages", ok: true, pages: ["a", page] } }, "pages")?.answer).toEqual({
      ok: false,
      error: { kind: "too-much-text", characters: maxPageCharacters + 1, limit: maxPageCharacters },
    });
  });

  it("turns pages with too much text in all into a typed error", () => {
    const page = "x".repeat(maxPageCharacters);
    const count = Math.floor(maxTextCharacters / maxPageCharacters) + 1;
    expect(parsePdfWorkerReply({ id: 1, answer: { task: "pages", ok: true, pages: Array.from({ length: count }, () => page) } }, "pages")?.answer).toEqual({
      ok: false,
      error: { kind: "too-much-text", characters: count * maxPageCharacters, limit: maxTextCharacters },
    });
  });

  it("accepts the worker's own too-much-text report", () => {
    const error = { kind: "too-much-text", characters: 5, limit: 4 };
    expect(parsePdfWorkerReply({ id: 1, answer: { ok: false, error } }, "pages")?.answer).toEqual({ ok: false, error });
  });

  it("refuses more pages than a PDF may have", () => {
    expect(parsePdfWorkerReply({ id: 1, answer: { task: "pages", ok: true, pages: Array.from({ length: maxReplyPages + 1 }, () => "") } }, "pages")).toBeUndefined();
  });

  it("shortens a long error message", () => {
    const answer = parsePdfWorkerReply({ id: 1, answer: { ok: false, error: { kind: "unreadable", message: "y".repeat(maxMessageCharacters * 10) } } }, "pages")?.answer;
    expect(answer).toEqual({ ok: false, error: { kind: "unreadable", message: "y".repeat(maxMessageCharacters) } });
  });
});
