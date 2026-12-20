import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addAnnotation,
  addMember,
  addPaper,
  ensureMember,
  finishJob,
  getAnnotation,
  getClaim,
  getPaper,
  getPaperCandidate,
  listAnnotations,
  listClaims,
  listMembers,
  listPaperCandidates,
  listPapers,
  listVisibleAnnotations,
  paperNote,
  proposeClaims,
  proposePapers,
  rejectClaim,
  rejectPaperCandidate,
  removeAnnotation,
  removePaper,
  replyToAnnotation,
  restoreLibrary,
  setPaperFile,
  startJob,
  updateAnnotation,
  verifyClaim,
  verifyPaperCandidate,
} from "./index";
import { openLibrary, type Library } from "./store";
import type { Member, Result } from "./types";

function testLibrary(prefix = "a", doc = new Y.Doc()): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(doc, {
    now: () => new Date(Date.UTC(2026, 11, 13, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

const csl = { type: "article-journal", title: "Digital twins for nuclear reactors" };
const quote = { exact: "the twin tracks the core", prefix: "", suffix: "" };

function seeded(): { library: Library; ezard: Member; paperId: string } {
  const library = testLibrary();
  const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const paper = value(addPaper(library, ezard.id, { csl, doi: "10.1016/j.anucene.2024.110000" }));
  return { library, ezard, paperId: paper.id };
}

describe("members and papers", () => {
  it("adds a member and a paper with author and time filled in", () => {
    const { library, ezard, paperId } = seeded();
    expect(listMembers(library)).toEqual([ezard]);
    expect(getPaper(library, paperId)).toMatchObject({ csl, addedBy: ezard.id, addedAt: "2026-12-13T00:00:01.000Z" });
  });

  it("ensureMember adds a member with a known id once, and two devices that both add it agree", () => {
    const a = testLibrary("a");
    const b = testLibrary("b");
    const owner = { id: "owner", name: "Ezard", color: "#F2B705" };
    const first = value(ensureMember(a, owner));
    expect(value(ensureMember(a, { ...owner, name: "Renamed" }))).toEqual(first);
    value(ensureMember(b, owner));
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(listMembers(a)).toHaveLength(1);
    expect(listMembers(a)).toEqual(listMembers(b));
  });

  it("refuses a paper from someone who is not a member", () => {
    const library = testLibrary();
    expect(addPaper(library, "nobody", { csl })).toMatchObject({ ok: false, error: "member-not-found" });
    expect(listPapers(library)).toEqual([]);
  });

  it("refuses bad bibliographic data without writing anything", () => {
    const { library, ezard } = seeded();
    const before = Y.encodeStateVector(library.doc);
    expect(addPaper(library, ezard.id, { csl: { type: "article", title: "" } })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addPaper(library, ezard.id, { csl, doi: "not a doi" })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("records the PDF file once it is known", () => {
    const { library, paperId } = seeded();
    const sha256 = "a".repeat(64);
    expect(value(setPaperFile(library, paperId, { sha256, pageCount: 12, driveFileId: "drive-1" }))).toMatchObject({ sha256, pageCount: 12 });
    expect(setPaperFile(library, paperId, { pageCount: 0 })).toMatchObject({ ok: false, error: "invalid-input" });
  });

  it("removing a paper removes its annotations, claims and note", () => {
    const { library, ezard, paperId } = seeded();
    value(addAnnotation(library, ezard.id, { paperId, kind: "highlight", page: 0, rects: [[1, 2, 3, 4]], quote, color: "#F2B705" }));
    const job = value(startJob(library, ezard.id, { kind: "extract-claims", paperIds: [paperId] }));
    value(proposeClaims(library, { jobId: job.id, paperId, claims: [{ text: "A claim", page: 0, quote }] }));
    paperNote(library, paperId)?.insert(0, [new Y.XmlText("note")]);
    value(removePaper(library, paperId));
    expect(listAnnotations(library, paperId, ezard.id)).toEqual([]);
    expect(listClaims(library)).toEqual([]);
    expect(library.doc.getXmlFragment(`note:${paperId}`).length).toBe(0);
    expect(paperNote(library, paperId)).toBeUndefined();
  });
});

describe("annotations", () => {
  it("adds, edits, replies to and removes an annotation", () => {
    const { library, ezard, paperId } = seeded();
    const added = value(addAnnotation(library, ezard.id, { paperId, kind: "highlight", page: 2, rects: [[10, 20, 30, 40]], quote, color: "#F2B705" }));
    expect(added).toMatchObject({ authorId: ezard.id, visibility: "team", comment: "", replies: [] });
    value(updateAnnotation(library, added.id, { comment: "Key result", color: "#1F3B2D" }));
    const reply = value(replyToAnnotation(library, ezard.id, added.id, "Agreed"));
    const [edited] = listAnnotations(library, paperId, ezard.id);
    expect(edited).toEqual({ ...added, comment: "Key result", color: "#1F3B2D", updatedAt: edited?.updatedAt, replies: [reply] });
    expect(edited?.updatedAt).not.toBe(added.updatedAt);
    value(removeAnnotation(library, added.id));
    expect(listAnnotations(library, paperId, ezard.id)).toEqual([]);
  });

  it("shows a private annotation only to its author", () => {
    const { library, ezard, paperId } = seeded();
    const other = value(addMember(library, { name: "Other", color: "#000000" }));
    value(addAnnotation(library, ezard.id, { paperId, kind: "note", page: 0, rects: [], color: "#F2B705", visibility: "private" }));
    expect(listAnnotations(library, paperId, ezard.id)).toHaveLength(1);
    expect(listAnnotations(library, paperId, other.id)).toHaveLength(0);
  });

  it("lists every annotation a member can see across the library in one call", () => {
    const { library, ezard, paperId } = seeded();
    const other = value(addMember(library, { name: "Other", color: "#000000" }));
    const second = value(addPaper(library, ezard.id, { csl: { type: "article", title: "Second" } }));
    const base = { kind: "highlight" as const, rects: [], color: "#F2B705" };
    const later = value(addAnnotation(library, ezard.id, { ...base, paperId: second.id, page: 0 }));
    const mine = value(addAnnotation(library, ezard.id, { ...base, paperId, page: 2, visibility: "private" }));
    const theirs = value(addAnnotation(library, other.id, { ...base, paperId, page: 1, visibility: "private" }));
    const shared = value(addAnnotation(library, other.id, { ...base, paperId, page: 3 }));
    expect(listVisibleAnnotations(library, ezard.id)).toEqual([mine, shared, later]);
    expect(listVisibleAnnotations(library, other.id)).toEqual([theirs, shared, later]);
    value(removePaper(library, paperId));
    expect(listVisibleAnnotations(library, ezard.id)).toEqual([later]);
  });

  it("keeps text box, image and ink annotations with their shapes", () => {
    const { library, ezard, paperId } = seeded();
    const text = value(addAnnotation(library, ezard.id, { paperId, kind: "text", page: 0, rects: [[10, 20, 110, 40]], fontSize: 14, rotation: 90, color: "#2EA8E5", comment: "Check this" }));
    const image = value(addAnnotation(library, ezard.id, { paperId, kind: "image", page: 1, rects: [[50, 60, 250, 260]], color: "#5FB236" }));
    const ink = value(
      addAnnotation(library, ezard.id, { paperId, kind: "ink", page: 2, rects: [[1, 2, 7, 8]], ink: { width: 2, paths: [[1, 2, 3, 4, 7, 8]] }, color: "#FF6666" }),
    );
    expect(listAnnotations(library, paperId, ezard.id)).toEqual([text, image, ink]);
    expect(text).toMatchObject({ kind: "text", fontSize: 14, rotation: 90, comment: "Check this" });
    expect(ink.ink).toEqual({ width: 2, paths: [[1, 2, 3, 4, 7, 8]] });
    expect(value(updateAnnotation(library, text.id, { comment: "Checked" }))).toMatchObject({ comment: "Checked", fontSize: 14 });
  });

  it("a stroke annotation reaches another device unchanged", () => {
    const { library, ezard, paperId } = seeded();
    const ink = value(
      addAnnotation(library, ezard.id, { paperId, kind: "ink", page: 0, rects: [[1, 2, 9, 9]], ink: { width: 3, paths: [[1, 2, 5, 6], [7, 8, 9, 9]] }, color: "#A28AE5" }),
    );
    const other = testLibrary("b");
    Y.applyUpdate(other.doc, Y.encodeStateAsUpdate(library.doc));
    expect(listAnnotations(other, paperId, ezard.id)).toEqual([ink]);
  });

  it("refuses shapes that do not fit the kind", () => {
    const { library, ezard, paperId } = seeded();
    const rect: [number, number, number, number] = [1, 2, 3, 4];
    const base = { paperId, page: 0, rects: [rect], color: "#F2B705" };
    const strokes = { width: 2, paths: [[1, 2, 3, 4]] };
    expect(addAnnotation(library, ezard.id, { ...base, kind: "ink" })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "highlight", ink: strokes })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "highlight", fontSize: 12 })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "ink", ink: { width: 2, paths: [[1, 2, 3]] } })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "ink", ink: { width: 0, paths: [[1, 2]] } })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "ink", ink: { width: 2, paths: [] } })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, kind: "text", fontSize: 0 })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(listAnnotations(library, paperId, ezard.id)).toEqual([]);
  });

  it("refuses a kind change that leaves a shape behind or missing", () => {
    const { library, ezard, paperId } = seeded();
    const ink = value(addAnnotation(library, ezard.id, { paperId, kind: "ink", page: 0, rects: [[1, 2, 3, 4]], ink: { width: 2, paths: [[1, 2, 3, 4]] }, color: "#F2B705" }));
    const text = value(addAnnotation(library, ezard.id, { paperId, kind: "text", page: 0, rects: [[1, 2, 3, 4]], fontSize: 12, color: "#F2B705" }));
    const mark = value(addAnnotation(library, ezard.id, { paperId, kind: "highlight", page: 0, rects: [[1, 2, 3, 4]], color: "#F2B705" }));
    expect(updateAnnotation(library, ink.id, { kind: "highlight" })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(updateAnnotation(library, text.id, { kind: "note" })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(updateAnnotation(library, mark.id, { kind: "ink" })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(value(updateAnnotation(library, mark.id, { kind: "underline" })).kind).toBe("underline");
    expect(getAnnotation(library, ink.id)?.kind).toBe("ink");
  });

  it("refuses an annotation on a missing paper or with a bad page", () => {
    const { library, ezard, paperId } = seeded();
    const base = { kind: "highlight" as const, rects: [], color: "#F2B705" };
    expect(addAnnotation(library, ezard.id, { ...base, paperId: "missing", page: 0 })).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(addAnnotation(library, ezard.id, { ...base, paperId, page: -1 })).toMatchObject({ ok: false, error: "invalid-input" });
    expect(addAnnotation(library, ezard.id, { ...base, paperId, page: 1.5 })).toMatchObject({ ok: false, error: "invalid-input" });
  });
});

describe("agent claims", () => {
  function withClaim(): ReturnType<typeof seeded> & { jobId: string } {
    const seed = seeded();
    const job = value(startJob(seed.library, seed.ezard.id, { kind: "extract-claims", paperIds: [seed.paperId] }));
    value(proposeClaims(seed.library, { jobId: job.id, paperId: seed.paperId, claims: [{ text: "The twin is accurate", page: 3, quote }] }));
    return { ...seed, jobId: job.id };
  }

  it("creates every proposed claim as pending", () => {
    const { library } = withClaim();
    expect(listClaims(library).map((claim) => claim.state)).toEqual(["pending"]);
  });

  it("a member verifies a claim, and the verifier and time are recorded", () => {
    const { library, ezard } = withClaim();
    const [claim] = listClaims(library, { state: "pending" });
    if (claim?.state !== "pending") {
      throw new Error("expected a pending claim");
    }
    const confirmed = value(verifyClaim(library, claim, ezard));
    expect(confirmed).toMatchObject({ state: "verified", verifiedBy: ezard.id, text: "The twin is accurate" });
    expect(confirmed).not.toHaveProperty("originalText");
    expect(getClaim(library, claim.id)).toEqual(confirmed);
  });

  it("verifying with an edit keeps the agent's original text", () => {
    const { library, ezard } = withClaim();
    const [claim] = listClaims(library);
    if (claim?.state !== "pending") {
      throw new Error("expected a pending claim");
    }
    expect(value(verifyClaim(library, claim, ezard, { text: "The twin is accurate within 2%" }))).toMatchObject({
      text: "The twin is accurate within 2%",
      originalText: "The twin is accurate",
    });
  });

  it("a claim is reviewed once: a second review is refused", () => {
    const { library, ezard } = withClaim();
    const [claim] = listClaims(library);
    if (claim?.state !== "pending") {
      throw new Error("expected a pending claim");
    }
    value(rejectClaim(library, claim, ezard, "Not in the paper"));
    expect(verifyClaim(library, claim, ezard)).toMatchObject({ ok: false, error: "already-reviewed" });
    expect(getClaim(library, claim.id)).toMatchObject({ state: "rejected", rejectionReason: "Not in the paper", rejectedBy: ezard.id });
  });

  it("a rejection needs a reason and a reviewer who is a member", () => {
    const { library, ezard } = withClaim();
    const [claim] = listClaims(library);
    if (claim?.state !== "pending") {
      throw new Error("expected a pending claim");
    }
    expect(rejectClaim(library, claim, ezard, "  ")).toMatchObject({ ok: false, error: "invalid-input" });
    expect(verifyClaim(library, claim, { ...ezard, id: "stranger" })).toMatchObject({ ok: false, error: "member-not-found" });
    expect(getClaim(library, claim.id)?.state).toBe("pending");
  });

  it("keeps the quote check result, and reads claims stored without one", () => {
    const { library, paperId, jobId } = withClaim();
    const [checked] = value(proposeClaims(library, { jobId, paperId, claims: [{ text: "Checked", page: 1, quote, quoteCheck: "other-page" }] }));
    expect(getClaim(library, checked?.id ?? "")).toMatchObject({ quoteCheck: "other-page" });
    expect(listClaims(library).filter((claim) => claim.quoteCheck === undefined)).toHaveLength(1);
  });

  it("a finished job cannot add claims", () => {
    const { library, paperId, jobId } = withClaim();
    value(finishJob(library, jobId, { outcome: "succeeded", model: "test-model" }));
    expect(proposeClaims(library, { jobId, paperId, claims: [{ text: "Late", page: 0, quote }] })).toMatchObject({ ok: false, error: "job-finished" });
  });

  it("a verified record written without a verifier is not read as verified", () => {
    const { library } = withClaim();
    const stored = library.doc.getMap("claims");
    for (const entry of stored.values()) {
      if (entry instanceof Y.Map) {
        entry.set("review", { state: "verified" });
      }
    }
    expect(listClaims(library)).toEqual([]);
  });
});

describe("papers found by an agent", () => {
  function withCandidates(): ReturnType<typeof seeded> & { jobId: string } {
    const seed = seeded();
    const job = value(startJob(seed.library, seed.ezard.id, { kind: "find-papers", paperIds: [], topic: "reactor digital twins" }));
    value(
      proposePapers(seed.library, job.id, [
        { csl: { type: "article", title: "Found one" }, arxivId: "2401.01234", reason: "Matches the topic" },
        { csl: { type: "article", title: "Found two" }, doi: "10.1000/xyz", reason: "Cited by the first" },
      ]),
    );
    return { ...seed, jobId: job.id };
  }

  it("found papers wait as pending and are not in the library", () => {
    const { library } = withCandidates();
    expect(listPaperCandidates(library).map((candidate) => candidate.state)).toEqual(["pending", "pending"]);
    expect(listPapers(library)).toHaveLength(1);
  });

  it("verifying a found paper adds it to the library, linked to the candidate", () => {
    const { library, ezard } = withCandidates();
    const [first] = listPaperCandidates(library);
    if (first?.state !== "pending") {
      throw new Error("expected a pending candidate");
    }
    const accepted = value(verifyPaperCandidate(library, first, ezard));
    expect(accepted.paper).toMatchObject({ arxivId: "2401.01234", addedBy: ezard.id, fromCandidate: first.id });
    expect(accepted.candidate.state).toBe("verified");
    expect(listPapers(library)).toHaveLength(2);
  });

  it("rejecting a found paper keeps it out of the library", () => {
    const { library, ezard } = withCandidates();
    const [, second] = listPaperCandidates(library);
    if (second?.state !== "pending") {
      throw new Error("expected a pending candidate");
    }
    value(rejectPaperCandidate(library, second, ezard, "Off topic"));
    expect(listPapers(library)).toHaveLength(1);
    expect(listPaperCandidates(library, { state: "rejected" })).toHaveLength(1);
  });

  it("rejecting a found paper keeps the agent's reason beside the person's reason", () => {
    const { library, ezard } = withCandidates();
    const [, second] = listPaperCandidates(library);
    if (second?.state !== "pending") {
      throw new Error("expected a pending candidate");
    }
    const rejected = value(rejectPaperCandidate(library, second, ezard, "Off topic"));
    expect(rejected).toMatchObject({ reason: "Cited by the first", rejectionReason: "Off topic", rejectedBy: ezard.id });
    expect(getPaperCandidate(library, second.id)).toMatchObject({ reason: "Cited by the first", rejectionReason: "Off topic" });
  });

  it("a found paper needs a DOI or an arXiv id", () => {
    const { library, jobId } = withCandidates();
    expect(proposePapers(library, jobId, [{ csl, reason: "no id" }])).toMatchObject({ ok: false, error: "invalid-input" });
  });
});

describe("restoring a version", () => {
  it("brings back removed items, drops new ones, undoes edits and counts each", () => {
    const { library, ezard, paperId } = seeded();
    const annotation = value(addAnnotation(library, ezard.id, { paperId, kind: "highlight", page: 0, rects: [], color: "#F2B705" }));
    paperNote(library, paperId)?.insert(0, [new Y.XmlText("saved note")]);
    const versionDoc = new Y.Doc();
    Y.applyUpdate(versionDoc, Y.encodeStateAsUpdate(library.doc));
    const version = testLibrary("v", versionDoc);
    value(updateAnnotation(library, annotation.id, { comment: "later" }));
    value(replyToAnnotation(library, ezard.id, annotation.id, "later reply"));
    value(addPaper(library, ezard.id, { csl: { type: "article", title: "Added later" } }));
    value(removeAnnotation(library, annotation.id));
    paperNote(library, paperId)?.insert(0, [new Y.XmlText("later ")]);
    expect(value(restoreLibrary(library, version))).toEqual({ added: 1, removed: 1, changed: 1 });
    expect(listPapers(library)).toEqual(listPapers(version));
    expect(listAnnotations(library, paperId, ezard.id)).toEqual([annotation]);
    expect(paperNote(library, paperId)?.toJSON()).toBe("saved note");
    value(replyToAnnotation(library, ezard.id, annotation.id, "after restore"));
    expect(listAnnotations(library, paperId, ezard.id)[0]?.replies).toHaveLength(1);
  });
});
