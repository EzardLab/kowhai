import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import { changeBetween, movedOnPage, readerToDraft, type AnnotationChange, type AnnotationDraft, type StoredAnnotation } from "./convert";
import { createAnnotationSession, type AnnotationStore, type UnsupportedAnnotation } from "./session";

const pageText = "Kowhai library. People and agents read papers together.";

interface Call {
  readonly op: "add" | "update" | "remove";
  readonly id: string;
}

function fakeStore(delay: () => Promise<void> = () => Promise.resolve()) {
  const rows = new Map<string, StoredAnnotation>();
  const calls: Call[] = [];
  let next = 0;
  const store: AnnotationStore = {
    add: async (draft: AnnotationDraft) => {
      await delay();
      next += 1;
      const row: StoredAnnotation = { ...draft, id: `core-${String(next)}`, authorId: "m1", createdAt: "t", updatedAt: "t" };
      rows.set(row.id, row);
      calls.push({ op: "add", id: row.id });
      return row;
    },
    update: async (id: string, change: AnnotationChange) => {
      await delay();
      const row = rows.get(id);
      if (row === undefined) {
        throw new Error(`no ${id}`);
      }
      const updated = { ...row, ...change };
      rows.set(id, updated);
      calls.push({ op: "update", id });
      return updated;
    },
    remove: async (id: string) => {
      await delay();
      if (!rows.delete(id)) {
        throw new Error(`no ${id}`);
      }
      calls.push({ op: "remove", id });
    },
  };
  return { store, rows, calls };
}

const base = {
  type: "highlight",
  color: "#ffd400",
  sortIndex: "00000|000557|00336",
  pageLabel: "1",
  position: { pageIndex: 0, rects: [[54, 445.6, 91.1, 455.4]] },
  text: "People and agents read",
  comment: "",
  tags: [],
  dateCreated: "2026-12-13T07:24:03.465Z",
  dateModified: "2026-12-13T07:24:03.465Z",
};

const fromReader = (id: string, fields: Record<string, unknown> = {}): ReaderAnnotation => {
  const [annotation] = parseReaderAnnotations([{ ...base, id, ...fields }]);
  if (annotation === undefined) {
    throw new Error("no annotation");
  }
  return annotation;
};

function open(store: AnnotationStore, stored: readonly StoredAnnotation[] = []) {
  const seen: { changes: (readonly StoredAnnotation[])[]; unsupported: UnsupportedAnnotation[]; errors: unknown[] } = { changes: [], unsupported: [], errors: [] };
  const session = createAnnotationSession({
    store,
    stored,
    pageText: () => Promise.resolve(pageText),
    onChange: (annotations) => seen.changes.push(annotations),
    onUnsupported: (annotations) => seen.unsupported.push(...annotations),
    onError: (error) => seen.errors.push(error),
  });
  return { session, seen };
}

describe("createAnnotationSession", () => {
  it("adds a new highlight with its quote and the words around it", async () => {
    const { store, rows } = fakeStore();
    const { session, seen } = open(store);
    await session.saved([fromReader("R1")]);
    expect([...rows.values()]).toMatchObject([{ id: "core-1", kind: "highlight", page: 0, quote: { exact: "People and agents read", prefix: "Kowhai library. ", suffix: " papers together." } }]);
    expect(session.storedIdFor("R1")).toBe("core-1");
    expect(seen.changes.at(-1)?.map((each) => each.id)).toEqual(["core-1"]);
  });

  it("changes the colour and comment of the stored annotation instead of adding another", async () => {
    const { store, rows, calls } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("R1")]);
    await session.saved([fromReader("R1", { color: "#2ea8e5", comment: "key sentence" })]);
    expect(calls.map((call) => call.op)).toEqual(["add", "update"]);
    expect(rows.get("core-1")).toMatchObject({ color: "#2ea8e5", comment: "key sentence" });
  });

  it("waits for the add to finish before applying an edit that arrives during it", async () => {
    const opened: { resolve: () => void } = { resolve: () => undefined };
    const gate = new Promise<void>((resolve) => {
      opened.resolve = resolve;
    });
    const { store, calls, rows } = fakeStore(() => gate);
    const { session } = open(store);
    const first = session.saved([fromReader("R1")]);
    const second = session.saved([fromReader("R1", { color: "#5fb236" })]);
    opened.resolve();
    await Promise.all([first, second]);
    expect(calls.map((call) => call.op)).toEqual(["add", "update"]);
    expect(rows.size).toBe(1);
    expect(rows.get("core-1")?.color).toBe("#5fb236");
  });

  it("changes colour and comment from the app's list and keeps the reader mapping", async () => {
    const { store, rows, calls } = fakeStore();
    const { session, seen } = open(store);
    await session.saved([fromReader("R1")]);
    expect(session.readerIdFor("core-1")).toBe("R1");
    const updated = await session.edit("core-1", { color: "#5fb236", comment: "check" });
    expect(updated).toMatchObject({ id: "core-1", color: "#5fb236", comment: "check" });
    expect(rows.get("core-1")).toMatchObject({ color: "#5fb236" });
    expect(seen.changes.at(-1)?.[0]?.color).toBe("#5fb236");
    await session.saved([fromReader("R1", { color: "#5fb236", comment: "check" })]);
    expect(calls.map((call) => call.op)).toEqual(["add", "update"]);
  });

  it("removes from the app's list and ignores the reader's echo of the delete", async () => {
    const { store, rows, calls } = fakeStore();
    const { session, seen } = open(store);
    await session.saved([fromReader("R1")]);
    await session.discard("core-1");
    await session.deleted(["R1"]);
    expect(rows.size).toBe(0);
    expect(calls.map((call) => call.op)).toEqual(["add", "remove"]);
    expect(seen.errors).toEqual([]);
    expect(await session.edit("core-1", { color: "#5fb236" })).toBeUndefined();
  });

  it("does not bring back an annotation removed from the app's list when a late save from the reader arrives", async () => {
    const { store, rows, calls } = fakeStore();
    const { session, seen } = open(store);
    await session.saved([fromReader("R1")]);
    await session.discard("core-1");
    await session.saved([fromReader("R1", { comment: "late" })]);
    expect(rows.size).toBe(0);
    expect(session.annotations()).toEqual([]);
    expect(calls.map((call) => call.op)).toEqual(["add", "remove"]);
    expect(seen.errors).toEqual([]);
  });

  it("keeps an annotation the reader brings back after the reader itself deleted it", async () => {
    const { store, rows } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("R1")]);
    await session.deleted(["R1"]);
    await session.saved([fromReader("R1")]);
    expect(rows.size).toBe(1);
  });

  it("moves a stored annotation to a new place under the same reader id, keeping colour and comment", async () => {
    const { store, rows, calls } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("R1", { color: "#5fb236", comment: "keep" })]);
    const moved = await session.move("core-1", { page: 2, rects: [[60, 300, 120, 310]], quote: { exact: "People and agents read", prefix: "x", suffix: "y" } });
    expect(moved).toMatchObject({ id: "core-2", page: 2, rects: [[60, 300, 120, 310]], color: "#5fb236", comment: "keep" });
    expect(calls.map((call) => call.op)).toEqual(["add", "remove", "add"]);
    expect([...rows.keys()]).toEqual(["core-2"]);
    expect(session.storedIdFor("R1")).toBe("core-2");
    expect(await session.move("core-1", { page: 0, rects: [[1, 2, 3, 4]] })).toBeUndefined();
  });

  it("removes the stored annotation when the reader deletes it", async () => {
    const { store, rows } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("R1")]);
    await session.deleted(["R1"]);
    expect(rows.size).toBe(0);
    expect(session.annotations()).toEqual([]);
  });

  it("replaces the stored annotation when it moves on the page", async () => {
    const { store, rows, calls } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("R1")]);
    await session.saved([fromReader("R1", { position: { pageIndex: 0, rects: [[54, 400, 120, 410]] }, text: "agents read papers" })]);
    expect(calls.map((call) => call.op)).toEqual(["add", "remove", "add"]);
    expect([...rows.values()]).toMatchObject([{ id: "core-2", quote: { exact: "agents read papers" } }]);
    expect(session.storedIdFor("R1")).toBe("core-2");
  });

  it("edits annotations it was opened with under their stored ids", async () => {
    const { store, rows } = fakeStore();
    const first = await store.add({ kind: "highlight", page: 0, rects: [[54, 445.6, 91.1, 455.4]], quote: { exact: "People and agents read", prefix: "", suffix: "" }, color: "#ffd400", comment: "" });
    const { session } = open(store, [first]);
    await session.saved([fromReader(first.id, { comment: "edited" })]);
    expect(rows.get(first.id)?.comment).toBe("edited");
    expect(rows.size).toBe(1);
  });

  it("keeps ink strokes, and an erased stroke replaces the stored one", async () => {
    const { store, rows, calls } = fakeStore();
    const { session } = open(store);
    await session.saved([fromReader("INK", { type: "ink", text: undefined, position: { pageIndex: 0, paths: [[1, 2, 3, 4], [5, 6, 7, 8]], width: 2 } })]);
    expect([...rows.values()]).toMatchObject([{ kind: "ink", ink: { width: 2, paths: [[1, 2, 3, 4], [5, 6, 7, 8]] }, rects: [[0, 1, 8, 9]] }]);
    await session.saved([fromReader("INK", { type: "ink", text: undefined, position: { pageIndex: 0, paths: [[1, 2, 3, 4]], width: 2 } })]);
    expect([...rows.values()]).toMatchObject([{ kind: "ink", ink: { width: 2, paths: [[1, 2, 3, 4]] } }]);
    expect(calls.map((call) => call.op)).toEqual(["add", "remove", "add"]);
  });

  it("saves the words typed into a text box as an edit, not a move", async () => {
    const { store, rows, calls } = fakeStore();
    const { session } = open(store);
    const position = { pageIndex: 0, fontSize: 14, rotation: 0, rects: [[10, 20, 110, 40]] };
    await session.saved([fromReader("TXT", { type: "text", text: undefined, comment: "", position })]);
    await session.saved([fromReader("TXT", { type: "text", text: undefined, comment: "Check this", position })]);
    expect([...rows.values()]).toMatchObject([{ kind: "text", fontSize: 14, comment: "Check this" }]);
    expect(calls.map((call) => call.op)).toEqual(["add", "update"]);
  });

  it("reports an annotation whose position it cannot read and stores nothing for it", async () => {
    const { store, rows } = fakeStore();
    const { session, seen } = open(store);
    await session.saved([fromReader("INK", { type: "ink", position: { pageIndex: 0, paths: [[1, 2, 3]], width: 2 } })]);
    expect(rows.size).toBe(0);
    expect(seen.unsupported.map((each) => each.readerId)).toEqual(["INK"]);
  });

  it("reports a failed write and keeps going", async () => {
    const { store, rows } = fakeStore();
    const failing: AnnotationStore = { ...store, update: () => Promise.reject(new Error("disk full")) };
    const { session, seen } = open(failing);
    await session.saved([fromReader("R1")]);
    await session.saved([fromReader("R1", { color: "#2ea8e5" })]);
    await session.deleted(["R1"]);
    expect(seen.errors).toHaveLength(1);
    expect(rows.size).toBe(0);
  });

  it("ends with the store holding exactly what the reader shows, whatever the order of events", async () => {
    const colors = ["#ffd400", "#ff6666", "#5fb236", "#2ea8e5"];
    const event = fc.oneof(
      fc.record({ type: fc.constant("save" as const), reader: fc.constantFrom("R1", "R2", "R3"), color: fc.constantFrom(...colors), comment: fc.constantFrom("", "a", "b"), top: fc.constantFrom(400, 445.6) }),
      fc.record({ type: fc.constant("delete" as const), reader: fc.constantFrom("R1", "R2", "R3") }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(event, { maxLength: 30 }), fc.boolean(), fc.array(fc.nat(4), { minLength: 1, maxLength: 20 }), async (events, awaitEach, waits) => {
        let call = 0;
        const { store, rows } = fakeStore(async () => {
          const hops = waits[call % waits.length] ?? 0;
          call += 1;
          for (let hop = 0; hop < hops; hop += 1) {
            await Promise.resolve();
          }
        });
        const { session, seen } = open(store);
        const shown = new Map<string, ReaderAnnotation>();
        const running: Promise<void>[] = [];
        for (const each of events) {
          let work: Promise<void>;
          if (each.type === "save") {
            const annotation = fromReader(each.reader, { color: each.color, comment: each.comment, position: { pageIndex: 0, rects: [[54, each.top, 91.1, each.top + 10]] } });
            shown.set(each.reader, annotation);
            work = session.saved([annotation]);
          } else if (shown.has(each.reader)) {
            shown.delete(each.reader);
            work = session.deleted([each.reader]);
          } else {
            continue;
          }
          if (awaitEach) {
            await work;
          } else {
            running.push(work);
          }
        }
        await Promise.all(running);
        await session.settled();
        const expected = [...shown.values()].map((annotation) => {
          const draft = readerToDraft(annotation, undefined);
          if (!draft.ok) {
            throw new Error(draft.message);
          }
          return draft.draft;
        });
        const actual = [...rows.values()];
        return (
          seen.errors.length === 0 &&
          actual.length === expected.length &&
          expected.every((draft) => actual.some((row) => !movedOnPage(row, draft) && Object.keys(changeBetween(row, draft)).length === 0))
        );
      }),
      { numRuns: 200 },
    );
  });
});
