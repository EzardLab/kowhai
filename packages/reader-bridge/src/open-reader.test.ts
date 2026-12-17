import { describe, expect, it } from "vitest";
import { parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import type { AnnotationChange, AnnotationDraft, StoredAnnotation } from "./convert";
import type { ReaderLocation } from "./boundaries/reader-window";
import { connectAnnotatedReader, type OpenReaderRequest, type ReaderHandle } from "./open-reader";
import type { AnnotationStore } from "./session";

const pageText = "Kowhai library. People and agents read papers together.";

const storedRow: StoredAnnotation = {
  id: "core-1",
  kind: "highlight",
  page: 0,
  rects: [[54, 445.6, 91.1, 455.4]],
  quote: { exact: "People and agents read", prefix: "Kowhai library. ", suffix: " papers together." },
  color: "#ffd400",
  comment: "",
  authorId: "m1",
  createdAt: "t",
  updatedAt: "t",
};

function fakeStore() {
  const rows = new Map<string, StoredAnnotation>([[storedRow.id, storedRow]]);
  let next = 1;
  const store: AnnotationStore = {
    add: (draft: AnnotationDraft) => {
      next += 1;
      const row: StoredAnnotation = { ...draft, id: `core-${String(next)}`, authorId: "m1", createdAt: "t", updatedAt: "t" };
      rows.set(row.id, row);
      return Promise.resolve(row);
    },
    update: (id: string, change: AnnotationChange) => {
      const row = rows.get(id);
      if (row === undefined) {
        return Promise.reject(new Error(`no ${id}`));
      }
      const updated = { ...row, ...change };
      rows.set(id, updated);
      return Promise.resolve(updated);
    },
    remove: (id: string) => {
      rows.delete(id);
      return Promise.resolve();
    },
  };
  return { store, rows };
}

function fakeReader() {
  const shown: string[] = [];
  const navigated: ReaderLocation[] = [];
  const set: unknown[][] = [];
  const unset: string[][] = [];
  const opened: { request: OpenReaderRequest | undefined } = { request: undefined };
  const open = (request: OpenReaderRequest): ReaderHandle => {
    opened.request = request;
    return {
      setAnnotations: (annotations) => set.push([...annotations]),
      unsetAnnotations: (ids) => unset.push([...ids]),
      pageText: () => Promise.resolve(pageText),
      show: (readerId) => shown.push(readerId),
      navigate: (location) => navigated.push(location),
    };
  };
  return { open, shown, navigated, set, unset, opened };
}

const drawn = (id: string): ReaderAnnotation => {
  const [annotation] = parseReaderAnnotations([
    {
      id,
      type: "highlight",
      color: "#ffd400",
      sortIndex: "00000|000557|00336",
      pageLabel: "1",
      position: { pageIndex: 0, rects: [[54, 430, 91.1, 440]] },
      text: "Kowhai library",
      comment: "",
      tags: [],
      dateCreated: "2026-12-17T01:00:00.000Z",
      dateModified: "2026-12-17T01:00:00.000Z",
    },
  ]);
  if (annotation === undefined) {
    throw new Error("no annotation");
  }
  return annotation;
};

function connect(startAt?: { readonly storedId?: string; readonly page: number }) {
  const reader = fakeReader();
  const { store, rows } = fakeStore();
  const changes: (readonly StoredAnnotation[])[] = [];
  const errors: unknown[] = [];
  const annotated = connectAnnotatedReader(reader.open, {
    pdf: new Uint8Array(),
    authorName: "Ezard",
    authorNameOf: () => "Ezard",
    stored: [storedRow],
    ...(startAt === undefined ? {} : { startAt }),
    store,
    onChange: (annotations) => changes.push(annotations),
    onNeedsRelocation: () => undefined,
    onUnsupported: () => undefined,
    onError: (error) => errors.push(error),
  });
  return { annotated, reader, rows, changes, errors };
}

describe("connectAnnotatedReader", () => {
  it("shows a stored annotation in the reader under the id the reader knows it by", () => {
    const { annotated, reader } = connect();
    expect(annotated.show("core-1")).toBe(true);
    expect(reader.shown).toEqual(["core-1"]);
  });

  it("shows an annotation drawn in this session by its reader id once it is saved", async () => {
    const { annotated, reader, changes } = connect();
    reader.opened.request?.onAnnotationsSaved([drawn("reader-new")]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const saved = changes.at(-1)?.find((annotation) => annotation.id !== "core-1");
    expect(saved).toBeDefined();
    expect(annotated.show(saved?.id ?? "")).toBe(true);
    expect(reader.shown).toEqual(["reader-new"]);
  });

  it("jumps to a stored annotation by its reader id, or to its page when the reader does not know it", () => {
    const { annotated, reader } = connect();
    annotated.jumpTo("core-1", 0);
    annotated.jumpTo("core-404", 4);
    expect(reader.navigated).toEqual([{ annotationID: "core-1" }, { pageIndex: 4 }]);
  });

  it("jumps to a page when no annotation is named", () => {
    const { annotated, reader } = connect();
    annotated.jumpTo(undefined, 3);
    expect(reader.navigated).toEqual([{ pageIndex: 3 }]);
  });

  it("opens the reader at the annotation it was asked to start at", () => {
    expect(connect({ storedId: "core-1", page: 0 }).reader.opened.request?.location).toEqual({ annotationID: "core-1" });
    expect(connect({ storedId: "core-404", page: 2 }).reader.opened.request?.location).toEqual({ pageIndex: 2 });
    expect(connect({ page: 5 }).reader.opened.request?.location).toEqual({ pageIndex: 5 });
    expect(connect().reader.opened.request?.location).toBeUndefined();
  });

  it("does nothing for an id it does not know", () => {
    const { annotated, reader } = connect();
    expect(annotated.show("core-404")).toBe(false);
    expect(reader.shown).toEqual([]);
  });

  it("saves a comment and redraws the annotation with it", async () => {
    const { annotated, reader, rows, errors } = connect();
    const updated = await annotated.edit("core-1", { comment: "Key claim for chapter 2" });
    expect(updated?.comment).toBe("Key claim for chapter 2");
    expect(rows.get("core-1")?.comment).toBe("Key claim for chapter 2");
    expect(reader.set.at(-1)).toEqual([expect.objectContaining({ id: "core-1", comment: "Key claim for chapter 2" })]);
    expect(errors).toEqual([]);
  });
});
