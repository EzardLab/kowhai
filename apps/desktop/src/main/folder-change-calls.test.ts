import { addPaper, addToPaperCollection, createPaperCollection, ensureMember, getPaperCollection, listJobs, listPaperCollections, openLibrary, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isClassifySuggestions } from "../shared/classify";
import { parseFolderChanges } from "../shared/folder-changes";
import { acceptSuggestion, pendingSuggestions, type ClassifyHost } from "./classify-calls";
import { proposeFolderChanges } from "./folder-change-calls";

function must<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function seeded() {
  let id = 0;
  let second = 0;
  const library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 18, 9, 0, (second += 1))).toISOString(),
  });
  const owner = must(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = must(addPaper(library, owner.id, { csl: { type: "article-journal", title: "Molten salt" } })).id;
  const reactors = must(createPaperCollection(library, owner.id, "Reactors")).id;
  const fusion = must(createPaperCollection(library, owner.id, "Fusion")).id;
  must(addToPaperCollection(library, reactors, [paper]));
  const host: ClassifyHost = { library, owner: () => owner };
  return { host, paper, reactors, fusion };
}

describe("folder changes asked for by an agent", () => {
  it("wait for a member, showing where a paper comes from, and happen only when accepted", () => {
    const { host, paper, reactors, fusion } = seeded();
    const outcome = proposeFolderChanges(host, [
      { kind: "create", newFolder: { name: "Empty", parentId: reactors }, reason: "r" },
      { kind: "copy", paperId: paper, to: { newFolder: { name: "Salts" } }, reason: "r" },
      { kind: "move", paperId: paper, fromFolderId: reactors, to: { folderId: fusion }, reason: "r" },
    ]);
    expect(outcome).toEqual({ ok: true, proposed: 3, skipped: [] });
    expect(listJobs(host.library)[0]?.outcome).toBe("succeeded");
    const pending = pendingSuggestions(host);
    expect(isClassifySuggestions(pending)).toBe(true);
    expect(pending.map((item) => [item.paperTitle, item.fromFolderPath])).toEqual([
      [undefined, undefined],
      ["Molten salt", undefined],
      ["Molten salt", "Reactors"],
    ]);
    expect(listPaperCollections(host.library).map((folder) => folder.name)).toEqual(["Reactors", "Fusion"]);
    expect(getPaperCollection(host.library, reactors)?.paperIds).toEqual([paper]);

    for (const suggestion of pending) {
      expect(acceptSuggestion(host, suggestion.id)).toMatchObject({ ok: true });
    }
    const folders = new Map(listPaperCollections(host.library).map((folder) => [folder.name, folder]));
    expect(folders.get("Empty")).toMatchObject({ parentId: reactors, paperIds: [] });
    expect(folders.get("Salts")?.paperIds).toEqual([paper]);
    expect(folders.get("Fusion")?.paperIds).toEqual([paper]);
    expect(folders.get("Reactors")?.paperIds).toEqual([]);
  });

  it("says which changes were left out and why", () => {
    const { host, paper, reactors, fusion } = seeded();
    const outcome = proposeFolderChanges(host, [
      { kind: "create", newFolder: { name: "reactors" }, reason: "r" },
      { kind: "copy", paperId: paper, to: { folderId: fusion }, reason: "r" },
      { kind: "copy", paperId: paper, to: { folderId: reactors }, reason: "r" },
      { kind: "copy", paperId: "missing", to: { folderId: reactors }, reason: "r" },
      { kind: "move", paperId: paper, fromFolderId: fusion, to: { folderId: reactors }, reason: "r" },
    ]);
    expect(outcome).toEqual({
      ok: true,
      proposed: 1,
      skipped: [
        { index: 0, reason: "collection-exists" },
        { index: 2, reason: "already-in-collection" },
        { index: 3, reason: "paper-not-found" },
        { index: 4, reason: "not-in-collection" },
      ],
    });
  });
});

describe("parseFolderChanges", () => {
  it("reads the three kinds", () => {
    const changes = [
      { kind: "create", newFolder: { name: "A", parentId: "f1" }, reason: "r" },
      { kind: "copy", paperId: "p1", to: { folderId: "f1" }, reason: "r" },
      { kind: "move", paperId: "p1", fromFolderId: "f1", to: { newFolder: { name: "B" } }, reason: "r" },
    ];
    expect(parseFolderChanges({ changes })).toEqual(changes);
  });

  it("refuses anything else", () => {
    const copy = { kind: "copy", paperId: "p1", to: { folderId: "f1" }, reason: "r" };
    const refused: unknown[] = [
      { kind: "remove", paperId: "p1", to: { folderId: "f1" }, reason: "r" },
      { ...copy, reason: " " },
      { ...copy, reason: "r".repeat(501) },
      { ...copy, paperId: "" },
      { ...copy, to: {} },
      { ...copy, to: { folderId: "f1", newFolder: { name: "B" } } },
      { ...copy, kind: "move" },
      { kind: "create", reason: "r" },
    ];
    for (const change of refused) {
      expect(parseFolderChanges({ changes: [change] }), JSON.stringify(change)).toBeUndefined();
    }
    expect(parseFolderChanges({ changes: [] })).toBeUndefined();
    expect(parseFolderChanges({ changes: Array.from({ length: 501 }, () => copy) })).toBeUndefined();
    expect(parseFolderChanges(null)).toBeUndefined();
  });
});
