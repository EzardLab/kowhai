import { addPaper, createPaperCollection, ensureMember, getPaperCollection, listCollectionSuggestions, listJobs, listPaperCollections, openLibrary, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isClassifySuggestions, parseClassifyReject, parseProposeInput } from "../shared/classify";
import { acceptSuggestion, agentClassifyCalls, classifyAcceptCall, classifyPendingCall, classifyProposeCall, classifyRejectCall, pendingSuggestions, proposeClassification, rejectSuggestion, type ClassifyHost } from "./classify-calls";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

function seeded(): { readonly host: ClassifyHost; readonly papers: readonly string[]; readonly reactors: string; readonly fusion: string } {
  let id = 0;
  let second = 0;
  const library: Library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 18, 9, 0, (second += 1))).toISOString(),
  });
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const papers = ["Molten salt reactor kinetics", "Tokamak edge plasma", "Graphite moderator ageing"].map((title) => {
    const paper = addPaper(library, owner.id, { csl: { type: "article-journal", title } });
    if (!paper.ok) {
      throw new Error(paper.message);
    }
    return paper.value.id;
  });
  const reactors = createPaperCollection(library, owner.id, "Reactors");
  if (!reactors.ok) {
    throw new Error(reactors.message);
  }
  const fusion = createPaperCollection(library, owner.id, "Fusion", reactors.value.id);
  if (!fusion.ok) {
    throw new Error(fusion.message);
  }
  const ownerMember: Member = member.value;
  return { host: { library, owner: () => ownerMember }, papers, reactors: reactors.value.id, fusion: fusion.value.id };
}

describe("classify input parsing", () => {
  it("reads proposals with an existing folder or a new folder, and refuses anything else", () => {
    expect(
      parseProposeInput({
        suggestions: [
          { paperId: "p1", folderId: "f1", reason: "about reactors" },
          { paperId: "p2", newFolder: { name: "Plasma", parentId: "f1" }, reason: "edge plasma" },
        ],
      }),
    ).toEqual({
      suggestions: [
        { paperId: "p1", folderId: "f1", reason: "about reactors" },
        { paperId: "p2", newFolder: { name: "Plasma", parentId: "f1" }, reason: "edge plasma" },
      ],
      allowNewFolders: false,
    });
    expect(parseProposeInput({ suggestions: [] })).toBeUndefined();
    expect(parseProposeInput({ suggestions: [{ paperId: "p1", folderId: "f1", reason: " " }] })).toBeUndefined();
    expect(parseProposeInput({ suggestions: [{ paperId: "p1", newFolder: { name: "" }, reason: "x" }] })).toBeUndefined();
    expect(parseProposeInput({ suggestions: [{ paperId: "p1", reason: "x" }], allowNewFolders: "yes" })).toBeUndefined();
    expect(parseProposeInput({ suggestions: [{ paperId: "p1", folderId: "f1", reason: "r".repeat(500) }] })).toBeDefined();
    expect(parseProposeInput({ suggestions: [{ paperId: "p1", folderId: "f1", reason: "r".repeat(501) }] })).toBeUndefined();
    expect(parseProposeInput({ suggestions: Array.from({ length: 501 }, () => ({ paperId: "p", folderId: "f", reason: "r" })) })).toBeUndefined();
    expect(parseClassifyReject({ suggestionId: "s1", reason: "" })).toEqual({ suggestionId: "s1", reason: "" });
    expect(parseClassifyReject({ suggestionId: "", reason: "x" })).toBeUndefined();
  });
});

describe("classify calls", () => {
  it("stores an agent's proposals as pending suggestions under a finished classify job, and lists them with folder paths", () => {
    const { host, papers, fusion } = seeded();
    const outcome = proposeClassification(host, {
      suggestions: [
        { paperId: papers[0] ?? "", folderId: fusion, reason: "fission, not fusion, but the folder is the closest" },
        { paperId: papers[1] ?? "", newFolder: { name: "Plasma", parentId: fusion }, reason: "edge plasma" },
      ],
      allowNewFolders: true,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      return;
    }
    expect(outcome.proposed.map((item) => item.paperId)).toEqual([papers[0], papers[1]]);
    expect(outcome.skipped).toEqual([]);
    const job = listJobs(host.library).find((found) => found.id === outcome.jobId);
    expect(job?.kind).toBe("classify");
    expect(job?.outcome).toBe("succeeded");
    const pending = pendingSuggestions(host);
    expect(isClassifySuggestions(pending)).toBe(true);
    expect(pending.map((item) => item.target)).toEqual([
      { kind: "existing", folderId: fusion, folderPath: "Reactors / Fusion" },
      { kind: "new", name: "Plasma", parentId: fusion, parentPath: "Reactors / Fusion" },
    ]);
    expect(pending[0]?.paperTitle).toBe("Molten salt reactor kinetics");
  });

  it("skips new folders unless they are allowed, unknown folders, and proposals with no folder", () => {
    const { host, papers } = seeded();
    const outcome = proposeClassification(host, {
      suggestions: [
        { paperId: papers[0] ?? "", newFolder: { name: "Plasma" }, reason: "r" },
        { paperId: papers[1] ?? "", folderId: "missing", reason: "r" },
        { paperId: papers[2] ?? "", reason: "r" },
        { paperId: "no-such-paper", folderId: "missing", reason: "r" },
      ],
      allowNewFolders: false,
    });
    expect(outcome).toMatchObject({
      ok: true,
      proposed: [],
      skipped: [
        { paperId: papers[0], reason: "new-folder-not-allowed" },
        { paperId: papers[1], reason: "collection-not-found" },
        { paperId: papers[2], reason: "no-folder" },
        { paperId: "no-such-paper", reason: "paper-not-found" },
      ],
    });
    expect(listCollectionSuggestions(host.library)).toEqual([]);
  });

  it("puts the paper in the folder when a member accepts, and leaves folders alone when they reject", () => {
    const { host, papers, reactors, fusion } = seeded();
    proposeClassification(host, {
      suggestions: [
        { paperId: papers[0] ?? "", folderId: reactors, reason: "r" },
        { paperId: papers[1] ?? "", folderId: fusion, reason: "r" },
      ],
      allowNewFolders: false,
    });
    const [first, second] = pendingSuggestions(host);
    expect(acceptSuggestion(host, first?.id ?? "")).toEqual({ ok: true, folderId: reactors });
    expect(getPaperCollection(host.library, reactors)?.paperIds).toEqual([papers[0]]);
    expect(rejectSuggestion(host, { suggestionId: second?.id ?? "", reason: "wrong folder" })).toEqual({ ok: true });
    expect(getPaperCollection(host.library, fusion)?.paperIds).toEqual([]);
    expect(pendingSuggestions(host)).toEqual([]);
    expect(acceptSuggestion(host, first?.id ?? "")).toMatchObject({ ok: false });
  });

  it("creates the new folder when its suggestion is accepted", () => {
    const { host, papers, fusion } = seeded();
    proposeClassification(host, { suggestions: [{ paperId: papers[1] ?? "", newFolder: { name: "Plasma", parentId: fusion }, reason: "r" }], allowNewFolders: true });
    const [only] = pendingSuggestions(host);
    const accepted = acceptSuggestion(host, only?.id ?? "");
    expect(accepted.ok).toBe(true);
    const plasma = listPaperCollections(host.library).find((found) => found.name === "Plasma");
    expect(plasma?.parentId).toBe(fusion);
    expect(plasma?.paperIds).toEqual([papers[1]]);
  });

  it("offers agents only proposing and reading, never accepting or rejecting", () => {
    expect(agentClassifyCalls.map((call) => call.channel)).toEqual([classifyPendingCall.channel, classifyProposeCall.channel]);
    expect(agentClassifyCalls.map((call) => call.channel)).not.toContain(classifyAcceptCall.channel);
    expect(agentClassifyCalls.map((call) => call.channel)).not.toContain(classifyRejectCall.channel);
  });
});
