import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addMember,
  addPaper,
  addToPaperCollection,
  createPaperCollection,
  finishJob,
  getCollectionSuggestion,
  getPaper,
  getPaperCollection,
  isPendingCollectionSuggestion,
  listCollectionSuggestions,
  listPaperCollections,
  proposeCollectionSuggestions,
  rejectCollectionSuggestion,
  removePaper,
  removePaperCollection,
  startJob,
  verifyCollectionSuggestion,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Member, Result } from "./types";

function testLibrary(): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `s-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Nothing at ${String(index)}`);
  }
  return item;
}

interface Seed {
  readonly library: Library;
  readonly ezard: Member;
  readonly first: string;
  readonly second: string;
  readonly reactors: string;
  readonly jobId: string;
}

function seeded(): Seed {
  const library = testLibrary();
  const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const first = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Small modular reactors" } })).id;
  const second = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Digital twins" } })).id;
  const reactors = value(createPaperCollection(library, ezard.id, "Reactors")).id;
  const jobId = value(startJob(library, ezard.id, { kind: "classify", paperIds: [first, second] })).id;
  return { library, ezard, first, second, reactors, jobId };
}

function expectNoWrite(library: Library, apply: () => unknown): void {
  const before = Y.encodeStateVector(library.doc);
  apply();
  expect(Y.encodeStateVector(library.doc)).toEqual(before);
}

describe("collection suggestions", () => {
  it("stores an agent's suggestion as pending and leaves every collection as it was", () => {
    const { library, first, reactors, jobId } = seeded();
    const proposal = value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "About SMR design" }]));
    expect(proposal.skipped).toEqual([]);
    expect(proposal.proposed).toEqual([
      expect.objectContaining({ paperId: first, jobId, target: { kind: "existing", collectionId: reactors }, reason: "About SMR design", state: "pending" }),
    ]);
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([]);
    expect(listCollectionSuggestions(library)).toEqual(proposal.proposed);
  });

  it("skips suggestions for unknown papers or collections, papers already there, duplicates and papers already waiting, and says why", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const other = value(createPaperCollection(library, ezard.id, "Other")).id;
    value(addToPaperCollection(library, other, [second]));
    value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "existing", collectionId: other }, reason: "first pass" }]));
    const proposal = value(
      proposeCollectionSuggestions(library, jobId, [
        { paperId: "missing", target: { kind: "existing", collectionId: reactors }, reason: "r" },
        { paperId: second, target: { kind: "existing", collectionId: "missing" }, reason: "r" },
        { paperId: second, target: { kind: "new", name: "Twins", parentId: "missing" }, reason: "r" },
        { paperId: second, target: { kind: "existing", collectionId: other }, reason: "r" },
        { paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "r" },
        { paperId: second, target: { kind: "existing", collectionId: reactors }, reason: "r" },
        { paperId: second, target: { kind: "new", name: "Twins" }, reason: "r" },
      ]),
    );
    expect(proposal.proposed.map((suggestion) => suggestion.paperId)).toEqual([second]);
    expect(proposal.skipped.map((skip) => skip.reason)).toEqual([
      "paper-not-found",
      "collection-not-found",
      "collection-not-found",
      "already-in-collection",
      "already-pending",
      "duplicate",
    ]);
  });

  it("points a new folder suggestion at the folder that already has that name in the same place", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const nested = value(createPaperCollection(library, ezard.id, "Thermal", reactors)).id;
    const proposal = value(
      proposeCollectionSuggestions(library, jobId, [
        { paperId: first, target: { kind: "new", name: " reactors " }, reason: "r" },
        { paperId: second, target: { kind: "new", name: "thermal", parentId: reactors }, reason: "r" },
      ]),
    );
    expect(proposal.proposed.map((suggestion) => suggestion.target)).toEqual([
      { kind: "existing", collectionId: reactors },
      { kind: "existing", collectionId: nested },
    ]);
  });

  it("refuses a job that is not a classify job, has finished or is unknown, and bad fields, and writes nothing", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const target = { kind: "existing", collectionId: reactors } as const;
    const findJob = value(startJob(library, ezard.id, { kind: "find-papers", paperIds: [], topic: "SMR" })).id;
    expectNoWrite(library, () => { expect(proposeCollectionSuggestions(library, findJob, [{ paperId: first, target, reason: "r" }])).toMatchObject({ ok: false, error: "invalid-input" }); });
    expect(proposeCollectionSuggestions(library, "nope", [{ paperId: first, target, reason: "r" }])).toMatchObject({ ok: false, error: "job-not-found" });
    expect(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target, reason: "  " }])).toMatchObject({ ok: false, error: "invalid-input" });
    expect(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "new", name: "" }, reason: "r" }])).toMatchObject({ ok: false, error: "invalid-input" });
    value(finishJob(library, jobId, { outcome: "succeeded" }));
    expect(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target, reason: "r" }])).toMatchObject({ ok: false, error: "job-finished" });
    expect(listCollectionSuggestions(library)).toEqual([]);
  });

  it("verifying a suggestion puts the paper in the folder and changes nothing about the paper", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const paperBefore = getPaper(library, first);
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "r" }])).proposed, 0);
    const accepted = value(verifyCollectionSuggestion(library, pending, ezard));
    expect(accepted.suggestion).toMatchObject({ id: pending.id, state: "verified", verifiedBy: ezard.id });
    expect(accepted.collection.paperIds).toEqual([first]);
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([first]);
    expect(getPaper(library, first)).toEqual(paperBefore);
    expect(getCollectionSuggestion(library, pending.id)?.state).toBe("verified");
    expect(verifyCollectionSuggestion(library, pending, ezard)).toMatchObject({ ok: false, error: "already-reviewed" });
  });

  it("verifying a new folder suggestion makes the folder once and puts later papers in the same folder", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const proposal = value(
      proposeCollectionSuggestions(library, jobId, [
        { paperId: first, target: { kind: "new", name: "Thermal hydraulics", parentId: reactors }, reason: "r" },
        { paperId: second, target: { kind: "new", name: "Thermal hydraulics", parentId: reactors }, reason: "r" },
      ]),
    );
    const made = value(verifyCollectionSuggestion(library, at(proposal.proposed, 0), ezard)).collection;
    expect(made).toMatchObject({ name: "Thermal hydraulics", parentId: reactors, createdBy: ezard.id, paperIds: [first] });
    const again = value(verifyCollectionSuggestion(library, at(proposal.proposed, 1), ezard)).collection;
    expect(again.id).toBe(made.id);
    expect(listPaperCollections(library).filter((found) => found.name === "Thermal hydraulics")).toHaveLength(1);
    expect(getPaperCollection(library, made.id)?.paperIds).toEqual([first, second].sort());
  });

  it("refuses to verify when the paper or folder has gone since, and writes nothing", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const proposed = value(
      proposeCollectionSuggestions(library, jobId, [
        { paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "r" },
        { paperId: second, target: { kind: "new", name: "Twins" }, reason: "r" },
      ]),
    ).proposed;
    const toGoneFolder = at(proposed, 0);
    const ofGonePaper = at(proposed, 1);
    value(removePaperCollection(library, reactors));
    value(removePaper(library, second));
    expectNoWrite(library, () => { expect(verifyCollectionSuggestion(library, toGoneFolder, ezard)).toMatchObject({ ok: false, error: "collection-not-found" }); });
    expectNoWrite(library, () => { expect(verifyCollectionSuggestion(library, ofGonePaper, ezard)).toMatchObject({ ok: false, error: "paper-not-found" }); });
    expect(listPaperCollections(library)).toEqual([]);
  });

  it("only a member of the library can verify or reject, so an agent cannot review its own suggestion", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "r" }])).proposed, 0);
    const stranger: Member = { ...ezard, id: "agent-1", name: "Claude" };
    expectNoWrite(library, () => { expect(verifyCollectionSuggestion(library, pending, stranger)).toMatchObject({ ok: false, error: "member-not-found" }); });
    expectNoWrite(library, () => { expect(rejectCollectionSuggestion(library, pending, stranger, "no")).toMatchObject({ ok: false, error: "member-not-found" }); });
    expect(getCollectionSuggestion(library, pending.id)?.state).toBe("pending");
  });

  it("refuses to verify a new folder whose parent folder has gone since, and writes nothing", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "new", name: "SMR", parentId: reactors }, reason: "r" }])).proposed, 0);
    value(removePaperCollection(library, reactors));
    expectNoWrite(library, () => { expect(verifyCollectionSuggestion(library, pending, ezard)).toMatchObject({ ok: false, error: "collection-not-found" }); });
    expect(listPaperCollections(library)).toEqual([]);
  });

  it("rejecting keeps the agent's reason, adds the reviewer's, and leaves the folders alone", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "About SMR" }])).proposed, 0);
    expect(rejectCollectionSuggestion(library, pending, ezard, " ")).toMatchObject({ ok: false, error: "invalid-input" });
    const rejected = value(rejectCollectionSuggestion(library, pending, ezard, "Belongs in Twins"));
    expect(rejected).toMatchObject({ state: "rejected", reason: "About SMR", rejectionReason: "Belongs in Twins", rejectedBy: ezard.id });
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([]);
    expect(verifyCollectionSuggestion(library, pending, ezard)).toMatchObject({ ok: false, error: "already-reviewed" });
    const next = value(proposeCollectionSuggestions(library, value(startJob(library, ezard.id, { kind: "classify", paperIds: [first] })).id, [
      { paperId: first, target: { kind: "existing", collectionId: reactors }, reason: "again" },
    ]));
    expect(next.proposed).toHaveLength(1);
  });

  it("lists suggestions by job, state and paper in the order they came", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const target = { kind: "existing", collectionId: reactors } as const;
    const proposed = value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, target, reason: "a" }, { paperId: second, target, reason: "b" }])).proposed;
    const a = at(proposed, 0);
    const b = at(proposed, 1);
    value(verifyCollectionSuggestion(library, b, ezard));
    expect(listCollectionSuggestions(library, { state: "pending" }).map((found) => found.id)).toEqual([a.id]);
    expect(listCollectionSuggestions(library, { paperId: second }).map((found) => found.id)).toEqual([b.id]);
    expect(listCollectionSuggestions(library, { jobId: "other" })).toEqual([]);
  });
});

describe("moving papers and making folders by suggestion", () => {
  const several = { severalPerPaper: true };

  it("a verified move puts the paper in the new folder and takes it out of the old one only", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
    const other = value(createPaperCollection(library, ezard.id, "Other")).id;
    value(addToPaperCollection(library, reactors, [first, second]));
    value(addToPaperCollection(library, other, [first]));
    const pending = at(
      value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, fromCollectionId: reactors, target: { kind: "existing", collectionId: twins }, reason: "r" }], several)).proposed,
      0,
    );
    expect(pending.fromCollectionId).toBe(reactors);
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([first, second].sort());
    value(verifyCollectionSuggestion(library, pending, ezard));
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([second]);
    expect(getPaperCollection(library, twins)?.paperIds).toEqual([first]);
    expect(getPaperCollection(library, other)?.paperIds).toEqual([first]);
  });

  it("a move to a folder that already holds the paper still takes it out of the old one", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
    value(addToPaperCollection(library, reactors, [first]));
    value(addToPaperCollection(library, twins, [first]));
    const target = { kind: "new", name: "twins" } as const;
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, fromCollectionId: reactors, target, reason: "r" }], several)).proposed, 0);
    value(verifyCollectionSuggestion(library, pending, ezard));
    expect(getPaperCollection(library, reactors)?.paperIds).toEqual([]);
    expect(getPaperCollection(library, twins)?.paperIds).toEqual([first]);
  });

  it("a move whose old folder has gone since still files the paper", () => {
    const { library, ezard, first, reactors, jobId } = seeded();
    const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
    value(addToPaperCollection(library, reactors, [first]));
    const target = { kind: "existing", collectionId: twins } as const;
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ paperId: first, fromCollectionId: reactors, target, reason: "r" }], several)).proposed, 0);
    value(removePaperCollection(library, reactors));
    expect(value(verifyCollectionSuggestion(library, pending, ezard)).collection.paperIds).toEqual([first]);
  });

  it("a suggestion without a paper makes an empty folder when a member verifies it, and nothing before", () => {
    const { library, ezard, reactors, jobId } = seeded();
    const target = { kind: "new", name: "Thermal", parentId: reactors } as const;
    const pending = at(value(proposeCollectionSuggestions(library, jobId, [{ target, reason: "r" }], several)).proposed, 0);
    expect(listPaperCollections(library).map((found) => found.name)).toEqual(["Reactors"]);
    expect(value(verifyCollectionSuggestion(library, pending, ezard)).collection).toMatchObject({ name: "Thermal", parentId: reactors, paperIds: [] });
  });

  it("refuses a suggestion without a paper that does not make a folder", () => {
    const { library, reactors, jobId } = seeded();
    const bad = [
      { target: { kind: "existing", collectionId: reactors }, reason: "r" },
      { fromCollectionId: reactors, target: { kind: "new", name: "Thermal" }, reason: "r" },
    ] as const;
    for (const suggestion of bad) {
      expectNoWrite(library, () => { expect(proposeCollectionSuggestions(library, jobId, [suggestion], several)).toMatchObject({ ok: false, error: "invalid-input" }); });
    }
  });

  it("lets one paper be suggested for several folders, but not twice for the same folder or moved twice out of the same one", () => {
    const { library, ezard, first, second, reactors, jobId } = seeded();
    const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
    value(addToPaperCollection(library, reactors, [first]));
    const toTwins = { paperId: first, target: { kind: "existing", collectionId: twins }, reason: "r" } as const;
    const proposal = value(
      proposeCollectionSuggestions(
        library,
        jobId,
        [
          { ...toTwins, fromCollectionId: reactors },
          { paperId: first, target: { kind: "new", name: "Cores" }, reason: "r" },
          { target: { kind: "new", name: "Cores" }, reason: "r" },
          toTwins,
          { paperId: first, fromCollectionId: reactors, target: { kind: "new", name: "Other" }, reason: "r" },
          { target: { kind: "new", name: "cores " }, reason: "r" },
          { target: { kind: "new", name: "reactors" }, reason: "r" },
          { paperId: second, fromCollectionId: reactors, target: { kind: "existing", collectionId: twins }, reason: "r" },
          { paperId: first, fromCollectionId: reactors, target: { kind: "existing", collectionId: reactors }, reason: "r" },
          { paperId: first, fromCollectionId: "missing", target: { kind: "existing", collectionId: twins }, reason: "r" },
        ],
        several,
      ),
    );
    expect(proposal.proposed).toHaveLength(3);
    expect(proposal.skipped.map((skip) => skip.reason)).toEqual([
      "duplicate",
      "duplicate",
      "duplicate",
      "collection-exists",
      "not-in-collection",
      "already-in-collection",
      "collection-not-found",
    ]);
    expect(value(proposeCollectionSuggestions(library, jobId, [toTwins], several)).skipped.map((skip) => skip.reason)).toEqual(["already-pending"]);
  });
});

const stepArbitrary = fc.oneof(
  fc.record({ kind: fc.constant("propose" as const), paper: fc.nat({ max: 3 }), folder: fc.nat({ max: 3 }), fresh: fc.boolean() }),
  fc.record({ kind: fc.constant("verify" as const), pick: fc.nat({ max: 20 }) }),
  fc.record({ kind: fc.constant("reject" as const), pick: fc.nat({ max: 20 }) }),
);

function memberships(library: Library): string[] {
  return listPaperCollections(library)
    .flatMap((found) => found.paperIds.map((paperId) => `${found.parentId ?? ""}/${found.name}:${paperId}`))
    .sort();
}

describe("collection suggestion review", () => {
  it("the folders change only by verified suggestions, each placing its paper in its folder", () => {
    fc.assert(
      fc.property(fc.array(stepArbitrary, { minLength: 1, maxLength: 60 }), (steps) => {
        const { library, ezard, first, second, reactors } = seeded();
        const third = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Third" } })).id;
        const twins = value(createPaperCollection(library, ezard.id, "Twins")).id;
        const papers = [first, second, third, "missing"];
        const folders = [reactors, twins, "missing", reactors];
        const jobId = value(startJob(library, ezard.id, { kind: "classify", paperIds: [] })).id;
        const expected = new Set(memberships(library));
        for (const step of steps) {
          if (step.kind === "propose") {
            const target = step.fresh ? ({ kind: "new", name: `Folder ${String(step.folder)}` } as const) : ({ kind: "existing", collectionId: at(folders, step.folder) } as const);
            value(proposeCollectionSuggestions(library, jobId, [{ paperId: at(papers, step.paper), target, reason: "r" }]));
            continue;
          }
          const pending = listCollectionSuggestions(library, { state: "pending" }).filter(isPendingCollectionSuggestion);
          const picked = pending[step.pick % Math.max(pending.length, 1)];
          if (picked === undefined) {
            continue;
          }
          if (step.kind === "reject") {
            value(rejectCollectionSuggestion(library, picked, ezard, "no"));
            continue;
          }
          const placed = value(verifyCollectionSuggestion(library, picked, ezard)).collection;
          expected.add(`${placed.parentId ?? ""}/${placed.name}:${picked.paperId ?? ""}`);
          if (picked.target.kind === "new") {
            expect(placed.name).toBe(picked.target.name);
          } else {
            expect(placed.id).toBe(picked.target.collectionId);
          }
        }
        expect(memberships(library)).toEqual([...expected].sort());
        expect(listCollectionSuggestions(library).every((found) => found.paperId !== undefined && papers.includes(found.paperId) && found.paperId !== "missing")).toBe(true);
      }),
    );
  });
});
