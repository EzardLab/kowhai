import { describe, expect, it } from "vitest";
import type { ReaderAnnotationRecord, ReaderBridge } from "../../shared/reader";
import { inReadingOrder, sha256Hex, storeFor, toStored } from "./reader-store";

const record: ReaderAnnotationRecord = {
  id: "a1",
  kind: "highlight",
  page: 0,
  rects: [[1, 700, 50, 712]],
  quote: { exact: "x", prefix: "", suffix: "" },
  color: "#ffd400",
  comment: "",
  authorId: "owner",
  createdAt: "2026-12-13T00:00:00.000Z",
  updatedAt: "2026-12-13T00:00:00.000Z",
};

describe("reader store in the renderer", () => {
  it("keeps a text box's font size and rotation and ink strokes", () => {
    const placed = { ...record };
    delete placed.quote;
    const text = toStored({ ...placed, kind: "text", fontSize: 18, rotation: 90 });
    const ink = toStored({ ...placed, kind: "ink", ink: { width: 2, paths: [[1, 2, 3, 4]] } });
    expect(text).toMatchObject({ kind: "text", fontSize: 18, rotation: 90 });
    expect(ink.ink).toEqual({ width: 2, paths: [[1, 2, 3, 4]] });
  });

  it("hashes a PDF the same way main stores it", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("sends drafts, changes and deletes for the opened paper through the bridge", async () => {
    const calls: unknown[] = [];
    const bridge: ReaderBridge = {
      openPaper: () => Promise.reject(new Error("not used")),
      openStoredPaper: () => Promise.reject(new Error("not used")),
      addAnnotation: (request) => {
        calls.push(["add", request]);
        return Promise.resolve(record);
      },
      updateAnnotation: (request) => {
        calls.push(["update", request]);
        return Promise.resolve({ ...record, color: "#5fb236" });
      },
      removeAnnotation: (id) => {
        calls.push(["remove", id]);
        return Promise.resolve();
      },
    };
    const store = storeFor(bridge, "paper-1");
    const stored = toStored(record);
    const draft = { kind: stored.kind, page: stored.page, rects: stored.rects, quote: record.quote ?? { exact: "x", prefix: "", suffix: "" }, color: stored.color, comment: stored.comment };
    expect(await store.add(draft)).toEqual(toStored(record));
    expect((await store.update("a1", { color: "#5fb236" })).color).toBe("#5fb236");
    await store.remove("a1");
    expect(calls).toEqual([
      ["add", { paperId: "paper-1", draft }],
      ["update", { id: "a1", change: { color: "#5fb236" } }],
      ["remove", "a1"],
    ]);
  });

  it("lists annotations by page, then from the top of the page down", () => {
    const low = toStored({ ...record, id: "low", rects: [[1, 100, 5, 110]] });
    const high = toStored({ ...record, id: "high", rects: [[1, 700, 5, 710]] });
    const next = toStored({ ...record, id: "next", page: 1 });
    expect(inReadingOrder([next, low, high]).map((each) => each.id)).toEqual(["high", "low", "next"]);
  });
});
