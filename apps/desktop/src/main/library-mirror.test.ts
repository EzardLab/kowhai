import { addPaper, ensureMember, listAnnotations, listPapers, openLibrary, paperNote, type Library, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { LibraryMirror, rendererOrigin } from "./library-mirror";
import { addSampleLibrary } from "./sample-library";

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function library(doc = new Y.Doc()): Library {
  let id = 0;
  return openLibrary(doc, { now: () => "2026-12-13T00:00:00.000Z", newId: () => `id-${String(++id)}` });
}

describe("LibraryMirror", () => {
  it("hands out the whole library, takes note edits and passes every change on", () => {
    const main = library();
    const owner = value(ensureMember(main, { id: "owner", name: "Owner", color: "#F2B705" }));
    const paper = value(addPaper(main, owner.id, { csl: { type: "article-journal", title: "Digital twins" } }));
    const mirror = new LibraryMirror(main.doc);
    const seen: Uint8Array[] = [];
    const origins: unknown[] = [];
    mirror.onUpdate((update) => seen.push(update));
    main.doc.on("update", (_update: Uint8Array, origin: unknown) => origins.push(origin));

    const copy = library(new Y.Doc());
    Y.applyUpdate(copy.doc, mirror.state());
    expect(listPapers(copy).map((each) => each.id)).toEqual([paper.id]);

    const edits: Uint8Array[] = [];
    copy.doc.on("update", (update: Uint8Array) => edits.push(update));
    paperNote(copy, paper.id)?.insert(0, [new Y.XmlText("note text")]);
    const [edit] = edits;
    if (edit === undefined) {
      throw new Error("No edit");
    }
    expect(mirror.applyNoteEdit(edit)).toBe(true);
    expect(paperNote(main, paper.id)?.toJSON()).toBe("note text");
    expect(origins).toEqual([rendererOrigin]);
    expect(seen).toHaveLength(1);

    value(addPaper(main, owner.id, { csl: { type: "article-journal", title: "Second" } }));
    expect(seen).toHaveLength(2);
    mirror.dispose();
    value(addPaper(main, owner.id, { csl: { type: "article-journal", title: "Third" } }));
    expect(seen).toHaveLength(2);
  });

  it("refuses anything that is not a note edit and leaves the library as it was", () => {
    const main = library();
    const mirror = new LibraryMirror(main.doc);
    const copy = library(new Y.Doc());
    const edits: Uint8Array[] = [];
    copy.doc.on("update", (update: Uint8Array) => edits.push(update));
    value(ensureMember(copy, { id: "owner", name: "Owner", color: "#F2B705" }));
    const before = Y.encodeStateVector(main.doc);
    expect(mirror.applyNoteEdit(edits[0])).toBe(false);
    expect(mirror.applyNoteEdit("not bytes")).toBe(false);
    expect(mirror.applyNoteEdit(undefined)).toBe(false);
    expect(Y.encodeStateVector(main.doc)).toEqual(before);
  });
});

describe("addSampleLibrary", () => {
  it("adds two papers with quoted highlights once, and only to an empty library", () => {
    const main = library();
    const owner = value(ensureMember(main, { id: "owner", name: "Owner", color: "#F2B705" }));
    expect(addSampleLibrary(main, owner)).toBe(2);
    expect(addSampleLibrary(main, owner)).toBe(0);
    const papers = listPapers(main);
    expect(papers).toHaveLength(2);
    const [first] = papers;
    if (first === undefined) {
      throw new Error("No paper");
    }
    const marks = listAnnotations(main, first.id, owner.id);
    expect(marks.map((mark) => mark.page)).toEqual([1, 4]);
    expect(marks.every((mark) => (mark.quote?.exact.length ?? 0) > 0)).toBe(true);
  });
});
