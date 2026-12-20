import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addAnnotation,
  addMember,
  addPaper,
  addToPaperCollection,
  createPaperCollection,
  listPaperCollections,
  listPapers,
  paperNote,
  removeAnnotation,
  removeFromPaperCollection,
  removePaper,
  removePaperCollection,
  renamePaperCollection,
  replyToAnnotation,
  setReadingStatus,
  updateAnnotation,
  withOrigin,
} from "./index";
import { collections, openLibrary, type Library } from "./store";
import type { Annotation, Result } from "./types";

const personOrigin = Symbol("person");
const agentOrigin = Symbol("agent");
const syncOrigin = Symbol("sync");
const statuses = ["unread", "reading", "read"] as const;

const personKinds = ["paper", "remove-paper", "annotate", "edit-annotation", "remove-annotation", "reply", "folder", "rename-folder", "remove-folder", "collect", "uncollect", "status"] as const;
const otherKinds = ["agent-paper", "agent-annotate", "sync-paper", "sync-annotate"] as const;

const opArbitrary = fc.record({
  kind: fc.constantFrom(...personKinds, ...otherKinds),
  pick: fc.nat({ max: 50 }),
  other: fc.nat({ max: 50 }),
  text: fc.string({ minLength: 1, maxLength: 8 }).filter((text) => text.trim().length > 0),
});

type Op = typeof opArbitrary extends fc.Arbitrary<infer T> ? T : never;

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function pick<T>(items: readonly T[], index: number): T | undefined {
  return items.length === 0 ? undefined : items[index % items.length];
}

function deps(prefix: string): { now: () => string; newId: () => string } {
  let tick = 0;
  let id = 0;
  return {
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  };
}

interface World {
  readonly person: Library;
  readonly agent: Library;
  readonly remote: Library;
  readonly ids: { readonly person: string; readonly agent: string; readonly remote: string };
  readonly annotations: string[];
  readonly others: Uint8Array[];
  readonly manager: Y.UndoManager;
}

function world(): World {
  const doc = new Y.Doc();
  const others: Uint8Array[] = [];
  const seed = openLibrary(doc, deps("seed"));
  const ids = {
    person: value(addMember(seed, { name: "Ezard", color: "#F2B705" })).id,
    agent: value(addMember(seed, { name: "Agent", color: "#0057B7" })).id,
    remote: value(addMember(seed, { name: "Other device", color: "#2E7D32" })).id,
  };
  for (const title of ["Seed one", "Seed two"]) {
    const paper = value(addPaper(seed, ids.person, { csl: { type: "article", title } })).id;
    const note = paperNote(seed, paper);
    if (note !== undefined) {
      doc.transact(() => {
        const paragraph = new Y.XmlElement("paragraph");
        paragraph.insert(0, [new Y.XmlText(`Note on ${title}`)]);
        note.insert(0, [paragraph]);
      });
    }
  }
  others.push(Y.encodeStateAsUpdate(doc));
  const remote = openLibrary(new Y.Doc(), { ...deps("remote"), origin: null });
  Y.applyUpdate(remote.doc, Y.encodeStateAsUpdate(doc));
  const person = openLibrary(doc, { ...deps("person"), origin: personOrigin });
  const scope = [
    ...collections.filter((name) => name !== "members").map((name) => doc.getMap(name)),
    ...listPapers(person).flatMap((paper) => paperNote(person, paper.id) ?? []),
  ];
  const manager = new Y.UndoManager(scope, { trackedOrigins: new Set([personOrigin]), captureTimeout: 0 });
  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin !== personOrigin && origin !== manager) {
      others.push(update);
    }
  });
  return { person, agent: withOrigin(openLibrary(doc, deps("agent")), agentOrigin), remote, ids, annotations: [], others, manager };
}

function papersOf(library: Library, by: string): string[] {
  return listPapers(library)
    .filter((paper) => paper.addedBy === by)
    .map((paper) => paper.id);
}

function annotate(library: Library, by: string, paperId: string | undefined, text: string): Annotation | undefined {
  if (paperId === undefined) {
    return undefined;
  }
  const added = addAnnotation(library, by, { paperId, kind: "highlight", page: 1, rects: [[0, 0, 1, 1]], quote: { exact: text, prefix: "", suffix: "" }, color: "#F2B705" });
  return added.ok ? added.value : undefined;
}

function sendRemote(state: World): void {
  Y.applyUpdate(state.person.doc, Y.encodeStateAsUpdate(state.remote.doc, Y.encodeStateVector(state.person.doc)), syncOrigin);
}

function run(state: World, op: Op): void {
  const { person, agent, remote, ids } = state;
  const ownPapers = papersOf(person, ids.person);
  const paper = pick(ownPapers, op.pick);
  const annotation = pick(state.annotations, op.pick);
  const folders = listPaperCollections(person);
  const folder = pick(folders, op.other);
  switch (op.kind) {
    case "paper":
      addPaper(person, ids.person, { csl: { type: "article", title: op.text } });
      return;
    case "remove-paper":
      if (paper !== undefined) {
        removePaper(person, paper);
      }
      return;
    case "annotate": {
      const added = annotate(person, ids.person, paper, op.text);
      if (added !== undefined) {
        state.annotations.push(added.id);
      }
      return;
    }
    case "edit-annotation":
      if (annotation !== undefined) {
        updateAnnotation(person, annotation, { comment: op.text });
      }
      return;
    case "remove-annotation":
      if (annotation !== undefined) {
        removeAnnotation(person, annotation);
      }
      return;
    case "reply":
      if (annotation !== undefined) {
        replyToAnnotation(person, ids.person, annotation, op.text);
      }
      return;
    case "folder":
      createPaperCollection(person, ids.person, op.text, op.pick % 2 === 0 ? folder?.id : undefined);
      return;
    case "rename-folder":
      if (folder !== undefined) {
        renamePaperCollection(person, folder.id, op.text);
      }
      return;
    case "remove-folder":
      if (folder !== undefined) {
        removePaperCollection(person, folder.id);
      }
      return;
    case "collect":
      if (folder !== undefined && paper !== undefined) {
        addToPaperCollection(person, folder.id, [paper]);
      }
      return;
    case "uncollect":
      if (folder !== undefined && paper !== undefined) {
        removeFromPaperCollection(person, folder.id, [paper]);
      }
      return;
    case "status": {
      const status = statuses[op.other % statuses.length];
      if (paper !== undefined && status !== undefined) {
        setReadingStatus(person, ids.person, paper, status);
      }
      return;
    }
    case "agent-paper":
      addPaper(agent, ids.agent, { csl: { type: "article", title: op.text } });
      return;
    case "agent-annotate":
      annotate(agent, ids.agent, pick(papersOf(agent, ids.agent), op.pick), op.text);
      return;
    case "sync-paper":
      addPaper(remote, ids.remote, { csl: { type: "article", title: op.text } });
      sendRemote(state);
      return;
    case "sync-annotate":
      annotate(remote, ids.remote, pick(papersOf(remote, ids.remote), op.pick), op.text);
      sendRemote(state);
      return;
  }
}

function snapshot(doc: Y.Doc, notes: readonly string[]): unknown {
  return {
    maps: Object.fromEntries(collections.map((name) => [name, doc.getMap(name).toJSON()])),
    notes: notes.map((id) => doc.getXmlFragment(`note:${id}`).toString()),
  };
}

function withoutPerson(state: World): Y.Doc {
  const doc = new Y.Doc();
  for (const update of state.others) {
    Y.applyUpdate(doc, update);
  }
  return doc;
}

describe("undo of a person's own writes", () => {
  it("takes back every person write and leaves agent and sync writes as they are", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary, { maxLength: 40 }), (ops) => {
        const state = world();
        const seedPapers = papersOf(state.person, state.ids.person);
        for (const op of ops) {
          run(state, op);
        }
        const before = snapshot(state.person.doc, seedPapers);
        const steps = state.manager.undoStack.length;
        while (state.manager.canUndo()) {
          state.manager.undo();
        }
        expect(snapshot(state.person.doc, seedPapers)).toEqual(snapshot(withoutPerson(state), seedPapers));
        for (let step = 0; step < steps; step++) {
          state.manager.redo();
        }
        expect(snapshot(state.person.doc, seedPapers)).toEqual(before);
        state.manager.destroy();
      }),
      { numRuns: 150 },
    );
  });

  it("never records agent or sync writes as a step to undo", () => {
    fc.assert(
      fc.property(fc.array(fc.record({ kind: fc.constantFrom(...otherKinds), pick: fc.nat({ max: 50 }), other: fc.nat({ max: 50 }), text: fc.constant("x") }), { maxLength: 20 }), (ops) => {
        const state = world();
        for (const op of ops) {
          run(state, op);
        }
        expect(state.manager.canUndo()).toBe(false);
        state.manager.destroy();
      }),
    );
  });
});
