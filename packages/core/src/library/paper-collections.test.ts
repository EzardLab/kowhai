import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addMember,
  addPaper,
  addToPaperCollection,
  createPaperCollection,
  getPaperCollection,
  listPaperCollections,
  listPapers,
  removeFromPaperCollection,
  removePaper,
  removePaperCollection,
  renamePaperCollection,
  restoreLibrary,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Result } from "./types";

function testLibrary(prefix = "a"): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function seeded(): { library: Library; by: string; first: string; second: string } {
  const library = testLibrary();
  const by = value(addMember(library, { name: "Ezard", color: "#F2B705" })).id;
  const first = value(addPaper(library, by, { csl: { type: "article", title: "First" } })).id;
  const second = value(addPaper(library, by, { csl: { type: "article", title: "Second" } })).id;
  return { library, by, first, second };
}

function copyTo(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc));
}

describe("paper collections", () => {
  it("creates an empty collection with a trimmed name, its author and time", () => {
    const { library, by } = seeded();
    const created = value(createPaperCollection(library, by, "  小型核反應爐 "));
    expect(created).toMatchObject({ name: "小型核反應爐", createdBy: by, paperIds: [] });
    expect(listPaperCollections(library)).toEqual([created]);
  });

  it("refuses a blank or used name and an unknown member, and writes nothing", () => {
    const { library, by } = seeded();
    const reactors = value(createPaperCollection(library, by, "Reactors"));
    const other = value(createPaperCollection(library, by, "Other"));
    const before = Y.encodeStateVector(library.doc);
    expect(createPaperCollection(library, by, "   ")).toMatchObject({ ok: false, error: "invalid-input" });
    expect(createPaperCollection(library, by, "reactors ")).toMatchObject({ ok: false, error: "name-taken" });
    expect(createPaperCollection(library, "nobody", "New")).toMatchObject({ ok: false, error: "member-not-found" });
    expect(renamePaperCollection(library, other.id, "REACTORS")).toMatchObject({ ok: false, error: "name-taken" });
    expect(renamePaperCollection(library, "missing", "New")).toMatchObject({ ok: false, error: "collection-not-found" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
    expect(value(renamePaperCollection(library, reactors.id, "REACTORS")).name).toBe("REACTORS");
  });

  it("holds a paper in several collections, once each, and takes it out of one", () => {
    const { library, by, first, second } = seeded();
    const one = value(createPaperCollection(library, by, "One"));
    const two = value(createPaperCollection(library, by, "Two"));
    value(addToPaperCollection(library, one.id, [first, second]));
    value(addToPaperCollection(library, one.id, [first]));
    value(addToPaperCollection(library, two.id, [first]));
    value(removeFromPaperCollection(library, one.id, [first]));
    expect(getPaperCollection(library, one.id)?.paperIds).toEqual([second]);
    expect(getPaperCollection(library, two.id)?.paperIds).toEqual([first]);
  });

  it("adds none of the papers when one is missing", () => {
    const { library, by, first } = seeded();
    const { id } = value(createPaperCollection(library, by, "One"));
    expect(addToPaperCollection(library, id, [first, "missing"])).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(addToPaperCollection(library, "missing", [first])).toMatchObject({ ok: false, error: "collection-not-found" });
    expect(getPaperCollection(library, id)?.paperIds).toEqual([]);
  });

  it("removing a collection keeps its papers, and removing a paper takes it out of its collections", () => {
    const { library, by, first, second } = seeded();
    const one = value(createPaperCollection(library, by, "One"));
    const two = value(createPaperCollection(library, by, "Two"));
    value(addToPaperCollection(library, one.id, [first, second]));
    value(addToPaperCollection(library, two.id, [first, second]));
    value(removePaperCollection(library, one.id));
    expect(listPapers(library)).toHaveLength(2);
    value(removePaper(library, first));
    expect(listPaperCollections(library).map(({ name, paperIds }) => ({ name, paperIds }))).toEqual([{ name: "Two", paperIds: [second] }]);
    expect(JSON.stringify(library.doc.getMap("paperCollections").toJSON())).not.toContain(first);
  });

  it("keeps a rename and papers added on two devices that were offline", () => {
    const { library, by, first, second } = seeded();
    const { id } = value(createPaperCollection(library, by, "One"));
    const other = testLibrary("b");
    copyTo(library, other);
    value(addToPaperCollection(library, id, [first]));
    value(addToPaperCollection(other, id, [second]));
    value(renamePaperCollection(other, id, "Renamed"));
    copyTo(library, other);
    copyTo(other, library);
    expect(getPaperCollection(library, id)).toMatchObject({ name: "Renamed", paperIds: [first, second].sort() });
    expect(listPaperCollections(other)).toEqual(listPaperCollections(library));
  });

  it("does not show a paper that another device removed", () => {
    const { library, by, first } = seeded();
    const { id } = value(createPaperCollection(library, by, "One"));
    const other = testLibrary("b");
    copyTo(library, other);
    value(addToPaperCollection(library, id, [first]));
    value(removePaper(other, first));
    copyTo(other, library);
    expect(getPaperCollection(library, id)?.paperIds).toEqual([]);
  });

  it("comes back as it was when a version is restored", () => {
    const { library, by, first, second } = seeded();
    const { id } = value(createPaperCollection(library, by, "One"));
    value(addToPaperCollection(library, id, [first]));
    const version = testLibrary("v");
    copyTo(library, version);
    value(renamePaperCollection(library, id, "Changed"));
    value(removeFromPaperCollection(library, id, [first]));
    value(addToPaperCollection(library, id, [second]));
    value(createPaperCollection(library, by, "Later"));
    value(restoreLibrary(library, version));
    expect(listPaperCollections(library)).toEqual(listPaperCollections(version));
  });
});
