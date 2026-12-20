import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addAnnotation,
  addMember,
  addPaper,
  addComparisonQuestion,
  addToPaperCollection,
  createComparison,
  createPaperCollection,
  editPaperDetails,
  finishJob,
  getReadingStatus,
  listAnnotations,
  listClaims,
  listComparisonCells,
  listComparisons,
  listJobs,
  listMembers,
  listPaperCandidates,
  listPaperCollections,
  listPapers,
  listSummaries,
  listVisibleAnnotations,
  paperNote,
  proposeClaims,
  proposeComparisonCells,
  proposePapers,
  proposeSummary,
  readingStatuses,
  rejectClaim,
  rejectComparisonCell,
  rejectPaperCandidate,
  rejectSummary,
  removeAnnotation,
  removeFromPaperCollection,
  removePaper,
  removePaperCollection,
  renamePaperCollection,
  replyToAnnotation,
  restoreLibrary,
  setReadingStatus,
  startJob,
  startReading,
  updateAnnotation,
  verifyClaim,
  verifyComparisonCell,
  verifyPaperCandidate,
  verifySummary,
} from "./index";
import { openLibrary, type Library } from "./store";

const opKinds = [
  "member",
  "paper",
  "remove-paper",
  "edit-details",
  "annotate",
  "edit-annotation",
  "remove-annotation",
  "reply",
  "job",
  "finish-job",
  "claims",
  "verify-claim",
  "reject-claim",
  "comparison",
  "question",
  "cells",
  "verify-cell",
  "reject-cell",
  "summary",
  "verify-summary",
  "reject-summary",
  "find-papers",
  "verify-candidate",
  "reject-candidate",
  "collection",
  "subcollection",
  "rename-collection",
  "remove-collection",
  "collect",
  "uncollect",
  "set-reading-status",
  "start-reading",
  "note",
  "sync",
] as const;

const opArbitrary = fc.record({
  replica: fc.nat({ max: 2 }),
  kind: fc.constantFrom(...opKinds),
  pick: fc.nat({ max: 50 }),
  other: fc.nat({ max: 2 }),
  text: fc.string({ minLength: 1, maxLength: 8 }).filter((text) => text.trim().length > 0),
  page: fc.nat({ max: 5 }),
});

type Op = typeof opArbitrary extends fc.Arbitrary<infer T> ? T : never;

function replica(index: number): Library {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => `2026-12-13T00:00:${String(tick++).padStart(4, "0")}Z`,
    newId: () => `r${String(index)}-${String(++id)}`,
  });
  const member = addMember(library, { name: `Device ${String(index)}`, color: "#F2B705" });
  if (member.ok) {
    const paper = addPaper(library, member.value.id, { csl: { type: "article", title: `Paper ${String(index)}` } });
    if (paper.ok) {
      startJob(library, member.value.id, { kind: "extract-claims", paperIds: [paper.value.id] });
    }
  }
  return library;
}

function pick<T>(items: readonly T[], index: number): T | undefined {
  return items.length === 0 ? undefined : items[index % items.length];
}

function sync(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)));
}

function run(libraries: readonly Library[], op: Op): void {
  const library = libraries[op.replica];
  if (library === undefined) {
    return;
  }
  const member = pick(listMembers(library), op.pick);
  const paper = pick(listPapers(library), op.pick);
  const annotation = paper === undefined || member === undefined ? undefined : pick(listAnnotations(library, paper.id, member.id), op.pick);
  const job = pick(listJobs(library), op.pick);
  const pendingClaim = pick(listClaims(library).filter((claim) => claim.state === "pending"), op.pick);
  const comparison = pick(listComparisons(library), op.other);
  const question = comparison === undefined ? undefined : pick(comparison.questions, op.pick);
  const row = comparison === undefined ? undefined : pick(comparison.paperIds, op.page);
  const pendingCell = pick(listComparisonCells(library).filter((cell) => cell.state === "pending"), op.pick);
  const pendingSummary = pick(listSummaries(library).filter((summary) => summary.state === "pending"), op.pick);
  const pendingCandidate = pick(listPaperCandidates(library).filter((candidate) => candidate.state === "pending"), op.pick);
  const paperCollection = pick(listPaperCollections(library), op.other);
  const quote = { exact: op.text, prefix: "", suffix: "" };
  switch (op.kind) {
    case "member":
      addMember(library, { name: op.text, color: "#F2B705" });
      return;
    case "paper":
      if (member !== undefined) {
        addPaper(library, member.id, { csl: { type: "article", title: op.text } });
      }
      return;
    case "remove-paper":
      if (paper !== undefined) {
        removePaper(library, paper.id);
      }
      return;
    case "edit-details":
      if (member !== undefined && paper !== undefined) {
        editPaperDetails(library, member.id, paper.id, op.other === 0 ? { title: op.text } : op.other === 1 ? { year: 1900 + op.page, venue: op.text } : { abstract: op.text, authors: [{ literal: op.text }] });
      }
      return;
    case "annotate":
      if (member !== undefined && paper !== undefined) {
        addAnnotation(library, member.id, {
          paperId: paper.id,
          kind: "highlight",
          page: op.page,
          rects: [[0, 0, op.page, op.page]],
          quote,
          color: "#F2B705",
          visibility: op.pick % 3 === 0 ? "private" : "team",
        });
      }
      return;
    case "edit-annotation":
      if (annotation !== undefined) {
        updateAnnotation(library, annotation.id, { comment: op.text });
      }
      return;
    case "remove-annotation":
      if (annotation !== undefined) {
        removeAnnotation(library, annotation.id);
      }
      return;
    case "reply":
      if (annotation !== undefined && member !== undefined) {
        replyToAnnotation(library, member.id, annotation.id, op.text);
      }
      return;
    case "job":
      if (member !== undefined) {
        startJob(library, member.id, { kind: op.pick % 2 === 0 ? "find-papers" : "extract-claims", paperIds: paper === undefined ? [] : [paper.id] });
      }
      return;
    case "finish-job":
      if (job !== undefined) {
        finishJob(library, job.id, { outcome: "succeeded" });
      }
      return;
    case "claims":
      if (job !== undefined && paper !== undefined) {
        proposeClaims(library, { jobId: job.id, paperId: paper.id, claims: [{ text: op.text, page: op.page, quote }] });
      }
      return;
    case "verify-claim":
      if (pendingClaim?.state === "pending" && member !== undefined) {
        verifyClaim(library, pendingClaim, member, op.pick % 2 === 0 ? { text: op.text } : undefined);
      }
      return;
    case "reject-claim":
      if (pendingClaim?.state === "pending" && member !== undefined) {
        rejectClaim(library, pendingClaim, member, op.text);
      }
      return;
    case "comparison":
      if (member !== undefined) {
        createComparison(library, member.id, { name: op.text, paperIds: paper === undefined ? [] : [paper.id], questions: [op.text] });
      }
      return;
    case "question":
      if (member !== undefined && comparison !== undefined) {
        addComparisonQuestion(library, member.id, comparison.id, op.text);
      }
      return;
    case "cells":
      if (job !== undefined && comparison !== undefined && question !== undefined && row !== undefined) {
        proposeComparisonCells(library, { jobId: job.id, comparisonId: comparison.id, cells: [{ paperId: row, questionId: question.id, text: op.text, page: op.page, quote }] });
      }
      return;
    case "verify-cell":
      if (pendingCell?.state === "pending" && member !== undefined) {
        verifyComparisonCell(library, pendingCell, member, op.pick % 2 === 0 ? { text: op.text } : undefined);
      }
      return;
    case "reject-cell":
      if (pendingCell?.state === "pending" && member !== undefined) {
        rejectComparisonCell(library, pendingCell, member, op.text);
      }
      return;
    case "summary":
      if (job !== undefined && paper !== undefined) {
        proposeSummary(library, { jobId: job.id, paperId: paper.id, text: op.text });
      }
      return;
    case "verify-summary":
      if (pendingSummary?.state === "pending" && member !== undefined) {
        verifySummary(library, pendingSummary, member, op.pick % 2 === 0 ? { text: op.text } : undefined);
      }
      return;
    case "reject-summary":
      if (pendingSummary?.state === "pending" && member !== undefined) {
        rejectSummary(library, pendingSummary, member, op.text);
      }
      return;
    case "find-papers":
      if (job !== undefined) {
        proposePapers(library, job.id, [{ csl: { type: "article", title: op.text }, arxivId: `2401.0${String(1000 + op.pick)}`, reason: op.text }]);
      }
      return;
    case "verify-candidate":
      if (pendingCandidate?.state === "pending" && member !== undefined) {
        verifyPaperCandidate(library, pendingCandidate, member);
      }
      return;
    case "reject-candidate":
      if (pendingCandidate?.state === "pending" && member !== undefined) {
        rejectPaperCandidate(library, pendingCandidate, member, op.text);
      }
      return;
    case "collection":
      if (member !== undefined) {
        createPaperCollection(library, member.id, op.text);
      }
      return;
    case "subcollection":
      if (member !== undefined && paperCollection !== undefined) {
        createPaperCollection(library, member.id, op.text, paperCollection.id);
      }
      return;
    case "rename-collection":
      if (paperCollection !== undefined) {
        renamePaperCollection(library, paperCollection.id, op.text);
      }
      return;
    case "remove-collection":
      if (paperCollection !== undefined) {
        removePaperCollection(library, paperCollection.id);
      }
      return;
    case "collect":
      if (paperCollection !== undefined && paper !== undefined) {
        addToPaperCollection(library, paperCollection.id, [paper.id]);
      }
      return;
    case "uncollect":
      if (paperCollection !== undefined && paper !== undefined) {
        removeFromPaperCollection(library, paperCollection.id, [paper.id]);
      }
      return;
    case "set-reading-status":
      if (member !== undefined && paper !== undefined) {
        setReadingStatus(library, member.id, paper.id, pick(readingStatuses, op.other) ?? "unread");
      }
      return;
    case "start-reading":
      if (member !== undefined && paper !== undefined) {
        startReading(library, member.id, paper.id);
      }
      return;
    case "note": {
      const note = paper === undefined ? undefined : paperNote(library, paper.id);
      if (note !== undefined) {
        note.insert(op.pick % (note.length + 1), [new Y.XmlText(op.text)]);
      }
      return;
    }
    case "sync": {
      const target = libraries[op.other];
      if (target !== undefined && target !== library) {
        sync(library, target);
      }
      return;
    }
  }
}

function copy(library: Library, index: number): Library {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(library.doc));
  return openLibrary(doc, { now: () => "2026-12-14T00:00:00Z", newId: () => `copy-${String(index)}` });
}

function snapshot(library: Library): unknown {
  const members = listMembers(library);
  const papers = listPapers(library);
  return {
    notes: papers.map((paper) => paperNote(library, paper.id)?.toJSON()),
    members,
    papers,
    reading: papers.map((paper) => members.map((member) => getReadingStatus(library, member.id, paper.id))),
    annotations: papers.map((paper) => members.map((member) => listAnnotations(library, paper.id, member.id))),
    jobs: listJobs(library),
    claims: listClaims(library),
    comparisons: listComparisons(library),
    cells: listComparisonCells(library),
    summaries: listSummaries(library),
    candidates: listPaperCandidates(library),
    collections: listPaperCollections(library),
  };
}

function storedCount(library: Library, name: string): number {
  return library.doc.getMap(name).size;
}

describe("library merge", () => {
  it("every device ends with the same library, whatever order edits and merges happen in", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary, { minLength: 10, maxLength: 120, size: "max" }), fc.array(fc.nat({ max: 2 }), { minLength: 3, maxLength: 3 }), (ops, order) => {
        const libraries = [replica(0), replica(1), replica(2)];
        for (const op of ops) {
          run(libraries, op);
        }
        for (const from of order) {
          for (const to of libraries) {
            const source = libraries[from];
            if (source !== undefined) {
              sync(source, to);
            }
          }
        }
        for (const from of libraries) {
          for (const to of libraries) {
            sync(from, to);
          }
        }
        const [first, ...rest] = libraries.map(snapshot);
        for (const other of rest) {
          expect(other).toEqual(first);
        }
        for (const library of libraries) {
          expect(listPapers(library)).toHaveLength(storedCount(library, "papers"));
          expect(listClaims(library)).toHaveLength(storedCount(library, "claims"));
          expect(listSummaries(library)).toHaveLength(storedCount(library, "paperSummaries"));
          expect(listPaperCandidates(library)).toHaveLength(storedCount(library, "paperCandidates"));
          expect(listPaperCollections(library)).toHaveLength(storedCount(library, "paperCollections"));
          const collectionIds = listPaperCollections(library).map((found) => found.id);
          for (const found of listPaperCollections(library)) {
            if (found.parentId !== undefined) {
              expect(collectionIds).toContain(found.parentId);
            }
          }
          expect(listJobs(library)).toHaveLength(storedCount(library, "jobs"));
          for (const claim of listClaims(library)) {
            if (claim.state === "verified") {
              expect(listMembers(library).map((member) => member.id)).toContain(claim.verifiedBy);
            }
          }
        }
      }),
      { numRuns: 300 },
    );
  }, 30_000);

  it("a member's annotations across the library are the annotations of each paper in turn", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary, { minLength: 10, maxLength: 120, size: "max" }), fc.nat({ max: 2 }), (ops, last) => {
        const libraries = [replica(0), replica(1), replica(2)];
        for (const op of ops) {
          run(libraries, op);
        }
        for (const from of libraries) {
          const to = libraries[last];
          if (to !== undefined) {
            sync(from, to);
          }
        }
        for (const library of libraries) {
          const papers = listPapers(library);
          for (const member of listMembers(library)) {
            expect(listVisibleAnnotations(library, member.id)).toEqual(papers.flatMap((paper) => listAnnotations(library, paper.id, member.id)));
          }
          expect(listVisibleAnnotations(library, "nobody")).toEqual(papers.flatMap((paper) => listAnnotations(library, paper.id, "nobody")));
        }
      }),
      { numRuns: 200 },
    );
  });

  it("an agent's claim only becomes verified through a member's review", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary.filter((op) => op.kind !== "verify-claim"), { minLength: 10, maxLength: 120, size: "max" }), (ops) => {
        const libraries = [replica(0), replica(1), replica(2)];
        for (const op of ops) {
          run(libraries, op);
        }
        for (const library of libraries) {
          expect(listClaims(library, { state: "verified" })).toEqual([]);
        }
      }),
      { numRuns: 200 },
    );
  }, 30_000);

  it("an agent's summary only becomes verified through a member's review", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary.filter((op) => op.kind !== "verify-summary"), { minLength: 10, maxLength: 120, size: "max" }), (ops) => {
        const libraries = [replica(0), replica(1), replica(2)];
        for (const op of ops) {
          run(libraries, op);
        }
        for (const library of libraries) {
          expect(listSummaries(library, { state: "verified" })).toEqual([]);
        }
      }),
      { numRuns: 200 },
    );
  }, 30_000);

  it("an agent's comparison cell only becomes verified through a member's review", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary.filter((op) => op.kind !== "verify-cell"), { minLength: 10, maxLength: 120, size: "max" }), (ops) => {
        const libraries = [replica(0), replica(1), replica(2)];
        for (const op of ops) {
          run(libraries, op);
        }
        for (const library of libraries) {
          expect(listComparisonCells(library, { state: "verified" })).toEqual([]);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("restoring a saved version brings back every list, and devices still agree after they sync", () => {
    fc.assert(
      fc.property(
        fc.array(opArbitrary, { minLength: 10, maxLength: 80, size: "max" }),
        fc.array(opArbitrary, { minLength: 10, maxLength: 80, size: "max" }),
        (before, after) => {
          const libraries = [replica(0), replica(1), replica(2)];
          for (const op of before) {
            run(libraries, op);
          }
          const [device] = libraries;
          if (device === undefined) {
            return;
          }
          const version = copy(device, 0);
          const saved = snapshot(version);
          for (const op of after) {
            run(libraries, op);
          }
          const restored = restoreLibrary(device, version);
          expect(restored.ok).toBe(true);
          expect(snapshot(device)).toEqual(saved);
          for (const name of ["members", "papers", "annotations", "jobs", "claims", "paperCandidates", "paperCollections", "paperSummaries", "comparisons", "comparisonCells"]) {
            expect(device.doc.getMap(name).toJSON()).toEqual(version.doc.getMap(name).toJSON());
          }
          const again = restoreLibrary(device, version);
          expect(again).toEqual({ ok: true, value: { added: 0, removed: 0, changed: 0 } });
          for (const from of libraries) {
            for (const to of libraries) {
              sync(from, to);
            }
          }
          const [first, ...rest] = libraries.map(snapshot);
          for (const other of rest) {
            expect(other).toEqual(first);
          }
        },
      ),
      { numRuns: 200 },
    );
  }, 30_000);
});
