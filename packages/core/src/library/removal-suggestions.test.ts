import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addMember,
  addPaper,
  addToPaperCollection,
  createPaperCollection,
  finishJob,
  getPaper,
  getPaperCollection,
  getCollectionSuggestion,
  getRemovalSuggestion,
  listPaperCollections,
  listPapers,
  listRemovalSuggestions,
  proposeCollectionSuggestions,
  proposeRemovals,
  rejectRemovalSuggestion,
  removePaper,
  removePaperCollection,
  startJob,
  verifyRemovalSuggestion,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Member, Result } from "./types";

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function seeded() {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 19, 0, 0, tick++)).toISOString(),
    newId: () => `r-${String(++id)}`,
  });
  const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const paper = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Small modular reactors" } })).id;
  const other = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Digital twins" } })).id;
  const reactors = value(createPaperCollection(library, ezard.id, "Reactors")).id;
  const cores = value(createPaperCollection(library, ezard.id, "Cores", reactors)).id;
  const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
  value(addToPaperCollection(library, cores, [paper, other]));
  const jobId = value(startJob(library, ezard.id, { kind: "classify", paperIds: [] })).id;
  const proposeOne = (target: Parameters<typeof proposeRemovals>[2][number]["target"]) => {
    const [pending] = value(proposeRemovals(library, jobId, [{ target, reason: "Not needed" }])).proposed;
    if (pending === undefined) {
      throw new Error("Nothing was proposed");
    }
    return pending;
  };
  return { library, ezard, paper, other, reactors, cores, twins, jobId, proposeOne };
}

function expectNoWrite(library: Library, apply: () => unknown): void {
  const before = Y.encodeStateVector(library.doc);
  apply();
  expect(Y.encodeStateVector(library.doc)).toEqual(before);
}

describe("removal suggestions", () => {
  it("wait as pending and remove nothing", () => {
    const { library, paper, twins, jobId } = seeded();
    const removals = [
      { target: { kind: "paper", paperId: paper }, reason: "Retracted" },
      { target: { kind: "collection", collectionId: twins }, reason: "Empty" },
    ] as const;
    const { proposed, skipped } = value(proposeRemovals(library, jobId, removals));
    expect(skipped).toEqual([]);
    expect(proposed).toMatchObject(removals.map((removal) => ({ ...removal, jobId, state: "pending" })));
    expect(listRemovalSuggestions(library, { state: "pending" })).toEqual(proposed);
    expect(listPapers(library)).toHaveLength(2);
    expect(listPaperCollections(library)).toHaveLength(3);
  });

  it("removes only the approved paper", () => {
    const { library, ezard, paper, other, cores, proposeOne } = seeded();
    const pending = proposeOne({ kind: "paper", paperId: paper });
    expect(value(verifyRemovalSuggestion(library, pending, ezard))).toMatchObject({ id: pending.id, state: "verified", verifiedBy: ezard.id });
    expect(listPapers(library).map((found) => found.id)).toEqual([other]);
    expect(getPaperCollection(library, cores)?.paperIds).toEqual([other]);
    expect(verifyRemovalSuggestion(library, pending, ezard)).toMatchObject({ ok: false, error: "already-reviewed" });
  });

  it("removes an approved folder with the folders inside it and keeps the papers", () => {
    const { library, ezard, reactors, twins, proposeOne } = seeded();
    value(verifyRemovalSuggestion(library, proposeOne({ kind: "collection", collectionId: reactors }), ezard));
    expect(listPaperCollections(library).map((found) => found.id)).toEqual([twins]);
    expect(listPapers(library)).toHaveLength(2);
  });

  it("settles an approval whose paper or folder has gone since", () => {
    const { library, ezard, paper, twins, proposeOne } = seeded();
    const ofPaper = proposeOne({ kind: "paper", paperId: paper });
    const ofFolder = proposeOne({ kind: "collection", collectionId: twins });
    value(removePaper(library, paper));
    value(removePaperCollection(library, twins));
    value(verifyRemovalSuggestion(library, ofPaper, ezard));
    value(verifyRemovalSuggestion(library, ofFolder, ezard));
    expect(listRemovalSuggestions(library, { state: "pending" })).toEqual([]);
  });

  it("rejects the folder changes waiting on an approved paper, and keeps the others", () => {
    const { library, ezard, paper, other, cores, twins, jobId, proposeOne } = seeded();
    const [copy, move, unrelated] = value(
      proposeCollectionSuggestions(
        library,
        jobId,
        [
          { paperId: paper, target: { kind: "existing", collectionId: twins }, reason: "r" },
          { paperId: paper, fromCollectionId: cores, target: { kind: "new", name: "Pumps" }, reason: "r" },
          { paperId: other, target: { kind: "existing", collectionId: twins }, reason: "r" },
        ],
        { severalPerPaper: true },
      ),
    ).proposed.map((found) => found.id);
    value(verifyRemovalSuggestion(library, proposeOne({ kind: "paper", paperId: paper }), ezard));
    for (const id of [copy, move]) {
      expect(getCollectionSuggestion(library, id ?? "")).toMatchObject({ state: "rejected", rejectedBy: ezard.id, rejectionReason: "Its paper was deleted" });
    }
    expect(getCollectionSuggestion(library, unrelated ?? "")?.state).toBe("pending");
  });

  it("rejects what waits on an approved folder or the folders inside it, and keeps the others", () => {
    const { library, ezard, paper, other, reactors, cores, twins, jobId, proposeOne } = seeded();
    const [into, from, under, unrelated] = value(
      proposeCollectionSuggestions(
        library,
        jobId,
        [
          { paperId: paper, target: { kind: "existing", collectionId: reactors }, reason: "r" },
          { paperId: other, fromCollectionId: cores, target: { kind: "existing", collectionId: twins }, reason: "r" },
          { target: { kind: "new", name: "Pumps", parentId: cores }, reason: "r" },
          { paperId: paper, target: { kind: "existing", collectionId: twins }, reason: "r" },
        ],
        { severalPerPaper: true },
      ),
    ).proposed.map((found) => found.id);
    const inner = proposeOne({ kind: "collection", collectionId: cores });
    const paperRemoval = proposeOne({ kind: "paper", paperId: other });
    value(verifyRemovalSuggestion(library, proposeOne({ kind: "collection", collectionId: reactors }), ezard));
    for (const id of [into, from, under]) {
      expect(getCollectionSuggestion(library, id ?? "")).toMatchObject({ state: "rejected", rejectedBy: ezard.id, rejectionReason: "Its folder was deleted" });
    }
    expect(getRemovalSuggestion(library, inner.id)).toMatchObject({ state: "rejected", rejectedBy: ezard.id, rejectionReason: "Its folder was deleted" });
    expect(getCollectionSuggestion(library, unrelated ?? "")?.state).toBe("pending");
    expect(getRemovalSuggestion(library, paperRemoval.id)?.state).toBe("pending");
  });

  it("keeps the paper when a member rejects, and the paper can be suggested again", () => {
    const { library, ezard, paper, proposeOne } = seeded();
    const pending = proposeOne({ kind: "paper", paperId: paper });
    expect(value(rejectRemovalSuggestion(library, pending, ezard, "Still reading"))).toMatchObject({ state: "rejected", reason: "Not needed", rejectionReason: "Still reading" });
    expect(getPaper(library, paper)).toBeDefined();
    expect(verifyRemovalSuggestion(library, pending, ezard)).toMatchObject({ ok: false, error: "already-reviewed" });
    expect(proposeOne({ kind: "paper", paperId: paper }).state).toBe("pending");
  });

  it("only a member can approve or reject", () => {
    const { library, ezard, paper, proposeOne } = seeded();
    const pending = proposeOne({ kind: "paper", paperId: paper });
    const stranger: Member = { ...ezard, id: "agent-1", name: "Claude" };
    expectNoWrite(library, () => { expect(verifyRemovalSuggestion(library, pending, stranger)).toMatchObject({ ok: false, error: "member-not-found" }); });
    expectNoWrite(library, () => { expect(rejectRemovalSuggestion(library, pending, stranger, "no")).toMatchObject({ ok: false, error: "member-not-found" }); });
    expect(getRemovalSuggestion(library, pending.id)?.state).toBe("pending");
  });

  it("skips what is not there, already waits or was asked for twice", () => {
    const { library, paper, other, jobId, proposeOne } = seeded();
    proposeOne({ kind: "paper", paperId: paper });
    const { proposed, skipped } = value(
      proposeRemovals(library, jobId, [
        { target: { kind: "paper", paperId: "missing" }, reason: "r" },
        { target: { kind: "collection", collectionId: "missing" }, reason: "r" },
        { target: { kind: "paper", paperId: paper }, reason: "r" },
        { target: { kind: "paper", paperId: other }, reason: "r" },
        { target: { kind: "paper", paperId: other }, reason: "r" },
      ]),
    );
    expect(proposed.map((found) => found.target)).toEqual([{ kind: "paper", paperId: other }]);
    expect(skipped.map((skip) => skip.reason)).toEqual(["paper-not-found", "collection-not-found", "already-pending", "duplicate"]);
  });

  it("refuses an empty reason and a job that is unknown, finished or of another kind, and writes nothing", () => {
    const { library, ezard, paper, jobId } = seeded();
    const target = { kind: "paper", paperId: paper } as const;
    const search = value(startJob(library, ezard.id, { kind: "find-papers", paperIds: [], topic: "SMR" })).id;
    expectNoWrite(library, () => {
      expect(proposeRemovals(library, jobId, [{ target, reason: " " }])).toMatchObject({ ok: false, error: "invalid-input" });
      expect(proposeRemovals(library, search, [{ target, reason: "r" }])).toMatchObject({ ok: false, error: "invalid-input" });
      expect(proposeRemovals(library, "nope", [{ target, reason: "r" }])).toMatchObject({ ok: false, error: "job-not-found" });
    });
    value(finishJob(library, jobId, { outcome: "succeeded" }));
    expect(proposeRemovals(library, jobId, [{ target, reason: "r" }])).toMatchObject({ ok: false, error: "job-finished" });
  });
});
