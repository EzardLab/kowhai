import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addMember, addPaper, removePaper, withOrigin } from "./index";
import { openLibrary, type Library } from "./store";
import type { Result } from "./types";

function testLibrary(origin?: unknown): Library {
  let id = 0;
  const deps = { now: () => "2026-12-20T00:00:00.000Z", newId: () => `o-${String(++id)}` };
  return openLibrary(new Y.Doc(), origin === undefined ? deps : { ...deps, origin });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function origins(library: Library): unknown[] {
  const seen: unknown[] = [];
  library.doc.on("afterTransaction", (transaction: Y.Transaction) => {
    seen.push(transaction.origin);
  });
  return seen;
}

describe("write origin", () => {
  it("writes with no origin when none is given", () => {
    const library = testLibrary();
    const seen = origins(library);
    addMember(library, { name: "Ezard", color: "#F2B705" });
    expect(seen).toEqual([null]);
  });

  it("passes the origin given to openLibrary to every write", () => {
    const person = Symbol("person");
    const library = testLibrary(person);
    const seen = origins(library);
    const by = value(addMember(library, { name: "Ezard", color: "#F2B705" })).id;
    const paper = value(addPaper(library, by, { csl: { type: "article", title: "First" } })).id;
    removePaper(library, paper);
    expect(seen).toEqual([person, person, person]);
  });

  it("gives a handle with another origin over the same document", () => {
    const person = Symbol("person");
    const agent = Symbol("agent");
    const library = testLibrary(person);
    const asAgent = withOrigin(library, agent);
    const seen = origins(library);
    const by = value(addMember(library, { name: "Ezard", color: "#F2B705" })).id;
    addPaper(asAgent, by, { csl: { type: "article", title: "By the agent" } });
    expect(asAgent.doc).toBe(library.doc);
    expect(seen).toEqual([person, agent]);
    expect(library.origin).toBe(person);
  });

  it("lets an undo manager take back one write as one step", () => {
    const person = Symbol("person");
    const library = testLibrary(person);
    const by = value(addMember(withOrigin(library, null), { name: "Ezard", color: "#F2B705" })).id;
    const manager = new Y.UndoManager([library.doc.getMap("papers"), library.doc.getMap("annotations")], { trackedOrigins: new Set([person]), captureTimeout: 0 });
    const first = value(addPaper(library, by, { csl: { type: "article", title: "First" } })).id;
    const second = value(addPaper(library, by, { csl: { type: "article", title: "Second" } })).id;
    expect(manager.undoStack).toHaveLength(2);
    manager.undo();
    expect(library.doc.getMap("papers").has(second)).toBe(false);
    expect(library.doc.getMap("papers").has(first)).toBe(true);
    manager.destroy();
  });
});
