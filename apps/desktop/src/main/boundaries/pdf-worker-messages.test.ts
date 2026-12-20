import { describe, expect, it } from "vitest";
import { parsePdfWorkerReply, parsePdfWorkerRequest } from "./pdf-worker-messages";

describe("parsePdfWorkerRequest", () => {
  it("reads a request", () => {
    const bytes = new Uint8Array([1]);
    expect(parsePdfWorkerRequest({ id: 3, task: "pages", bytes })).toEqual({ id: 3, task: "pages", bytes });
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
});
