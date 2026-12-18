import {
  addMember,
  addPaper,
  addToPaperCollection,
  createPaperCollection,
  listCollectionSuggestions,
  listJobs,
  listPaperCollections,
  openLibrary,
  type Library,
  type Member,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { RawSuggestion } from "./boundaries/classify-output";
import type { ClassifyOptions, ClassifyResult } from "./classify";
import { classifyPaperFor, folderPaths, runClassifyJob, unfiledPaperIds } from "./classify-job";
import { classifyStream } from "./testing/classify-fixtures";
import { fakeEnv, tempDir } from "./testing/fake-claude";

interface Seed {
  readonly library: Library;
  readonly member: Member;
  readonly papers: readonly string[];
  readonly reactors: string;
  readonly smr: string;
}

function value<T>(result: { ok: true; value: T } | { ok: false; error: string; message: string }): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function setup(count = 4): Seed {
  let tick = 0;
  let id = 0;
  const library = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(++id)}`,
  });
  const member = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const reactors = value(createPaperCollection(library, member.id, "Reactors")).id;
  const smr = value(createPaperCollection(library, member.id, "SMR", reactors)).id;
  const papers = Array.from({ length: count }, (_, index) => value(addPaper(library, member.id, { csl: { type: "article-journal", title: `Paper ${String(index + 1)}` } })).id);
  return { library, member, papers, reactors, smr };
}

function labelOf(options: ClassifyOptions, path: string): string {
  const folder = options.folders.find((each) => each.path === path);
  if (folder === undefined) {
    throw new Error(`No folder ${path}`);
  }
  return folder.label;
}

function answering(answer: (options: ClassifyOptions) => readonly RawSuggestion[], seen: ClassifyOptions[] = []): (options: ClassifyOptions) => Promise<ClassifyResult> {
  return (options) => {
    seen.push(options);
    return Promise.resolve({
      ok: true,
      suggestions: answer(options),
      unreadable: 0,
      run: { ok: true, text: "", structured: undefined, sessionId: "session-1", numTurns: 1, durationMs: 1, costUsd: undefined, claudePath: "claude" },
    });
  };
}

describe("runClassifyJob", () => {
  it("replays a recorded run and stores only the suggestions that point at known papers and folders", async () => {
    const { library, member, papers } = setup(4);
    const result = await runClassifyJob(library, {
      paperIds: papers,
      requestedBy: member.id,
      allowNewFolders: true,
      workRoot: tempDir("work"),
      timeoutMs: 15_000,
      homeDir: tempDir("home"),
      env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: classifyStream }),
    });
    expect(result.ok).toBe(true);
    expect(result.papers.map((report) => report.outcome.kind)).toEqual(["proposed", "proposed", "skipped", "no-suggestion"]);
    expect(result.papers[2]?.outcome).toEqual({ kind: "skipped", reason: "unknown-folder" });
    expect(result.unreadable).toBe(2);
    expect(result.job).toMatchObject({ kind: "classify", outcome: "succeeded", model: "claude-synthetic", sessionId: "3c9a51f2-synthetic-classify-0001", summary: "4 papers, 2 suggested, 1 skipped, 1 left out" });
    expect(listCollectionSuggestions(library, { state: "pending" })).toHaveLength(2);
    expect(listPaperCollections(library).every((collection) => collection.paperIds.length === 0)).toBe(true);
  });

  it("refuses new folders unless they were allowed, and changes no folder either way", async () => {
    const { library, member, papers, reactors } = setup(2);
    const classify = answering((options) => [
      { paper: "P1", newFolder: { name: "Twins", parent: labelOf(options, "Reactors") }, reason: "R" },
      { paper: "P2", folder: labelOf(options, "Reactors / SMR"), reason: "R" },
    ]);
    const refused = await runClassifyJob(library, { paperIds: papers, requestedBy: member.id, classify, timeoutMs: 1_000 });
    expect(refused.papers.map((report) => report.outcome)).toEqual([
      { kind: "skipped", reason: "new-folder-not-allowed" },
      expect.objectContaining({ kind: "proposed" }),
    ]);
    const allowed = await runClassifyJob(library, { paperIds: [papers[0] ?? ""], requestedBy: member.id, classify, allowNewFolders: true, timeoutMs: 1_000 });
    expect(allowed.papers[0]?.outcome).toMatchObject({ kind: "proposed", suggestion: { target: { kind: "new", name: "Twins", parentId: reactors } } });
    expect(listPaperCollections(library).map((collection) => collection.name).sort()).toEqual(["Reactors", "SMR"]);
  });

  it("sends papers in batches with their own labels and tells later batches the new folder names", async () => {
    const { library, member, papers } = setup(5);
    const seen: ClassifyOptions[] = [];
    const classify = answering((options) => options.papers.map((paper) => ({ paper: paper.label, newFolder: { name: "Loops" }, reason: "R" })), seen);
    const result = await runClassifyJob(library, { paperIds: papers, requestedBy: member.id, classify, allowNewFolders: true, batchSize: 2, timeoutMs: 1_000 });
    expect(seen.map((options) => options.papers.map((paper) => paper.label))).toEqual([["P1", "P2"], ["P1", "P2"], ["P1"]]);
    expect(seen.map((options) => options.newFolderNames)).toEqual([[], ["Loops"], ["Loops"]]);
    expect(result.papers.every((report) => report.outcome.kind === "proposed")).toBe(true);
    expect(listJobs(library).filter((job) => job.kind === "classify")).toHaveLength(1);
  });

  it("finishes the job as failed when Claude Code fails, keeping what earlier batches proposed", async () => {
    const { library, member, papers, smr } = setup(3);
    let calls = 0;
    const classify = (options: ClassifyOptions): Promise<ClassifyResult> => {
      calls += 1;
      if (calls === 2) {
        return Promise.resolve({ ok: false, error: { kind: "bad-suggestions", message: "not JSON" } });
      }
      return answering(() => [{ paper: "P1", folder: labelOf(options, "Reactors / SMR"), reason: "R" }])(options);
    };
    const result = await runClassifyJob(library, { paperIds: papers, requestedBy: member.id, classify, batchSize: 1, timeoutMs: 1_000 });
    expect(result.ok).toBe(false);
    expect(result.error).toEqual({ kind: "bad-suggestions", message: "not JSON" });
    expect(result.job).toMatchObject({ outcome: "failed", summary: "bad-suggestions: not JSON" });
    expect(listCollectionSuggestions(library).map((suggestion) => suggestion.target)).toEqual([{ kind: "existing", collectionId: smr }]);
  });

  it("refuses an empty list and unknown papers without asking Claude Code", async () => {
    const { library, member } = setup(1);
    const seen: ClassifyOptions[] = [];
    const classify = answering(() => [], seen);
    expect(await runClassifyJob(library, { paperIds: [], requestedBy: member.id, classify, timeoutMs: 1_000 })).toMatchObject({ ok: false, error: { kind: "no-papers" } });
    expect(await runClassifyJob(library, { paperIds: ["missing"], requestedBy: member.id, classify, timeoutMs: 1_000 })).toMatchObject({ ok: false, error: { kind: "library", code: "paper-not-found" } });
    expect(seen).toHaveLength(0);
  });
});

describe("unfiledPaperIds", () => {
  it("lists papers in no folder and with no suggestion waiting", async () => {
    const { library, member, papers, smr } = setup(3);
    value(addToPaperCollection(library, smr, [papers[0] ?? ""]));
    await runClassifyJob(library, { paperIds: [papers[1] ?? ""], requestedBy: member.id, classify: answering((options) => [{ paper: "P1", folder: labelOf(options, "Reactors"), reason: "R" }]), timeoutMs: 1_000 });
    expect(unfiledPaperIds(library)).toEqual([papers[2]]);
  });
});

describe("what Claude Code reads", () => {
  it("shows each folder by its full path and a paper's authors, year, keywords and abstract", () => {
    const { library, member } = setup(0);
    expect([...folderPaths(listPaperCollections(library)).values()].sort()).toEqual(["Reactors", "Reactors / SMR"]);
    const paper = value(
      addPaper(library, member.id, {
        csl: { type: "article-journal", title: "T", author: [{ family: "Li", given: "Wei" }, { literal: "IAEA" }, { bad: 1 }], issued: { "date-parts": [[2024, 3]] }, keyword: "SMR; core, 熱流", abstract: "About cores." },
      }),
    );
    expect(classifyPaperFor(paper, "P1")).toEqual({ label: "P1", title: "T", authors: ["Wei Li", "IAEA"], year: 2024, keywords: ["SMR", "core", "熱流"], abstract: "About cores." });
  });
});
