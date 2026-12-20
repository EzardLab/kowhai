import {
  addAnnotation,
  addMember,
  addPaper,
  addToPaperCollection,
  removePaper,
  removePaperCollection,
  createPaperCollection,
  getClaim,
  listAnnotations,
  listPaperCollections,
  listPapers,
  openLibrary,
  proposeClaims,
  startJob,
  updateAnnotation,
  verifyClaim,
  withOrigin,
  isPendingClaim,
  removeAnnotation,
  type Library,
  type Member,
  type Result,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { UndoState } from "../shared/undo";
import { UndoHistory, importLabel, type PersonWrite } from "./undo-history";

const syncOrigin = Symbol("sync");
const quote = { exact: "Attention is all you need", prefix: "", suffix: "" };
const fileA = "a".repeat(64);
const fileB = "b".repeat(64);

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function library(doc: Y.Doc, prefix: string): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(doc, { now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)).toISOString(), newId: () => `${prefix}-${String(++id)}` });
}

interface Clock {
  now: number;
  readonly timers: { at: number; run: () => void; stopped: boolean }[];
  advance: (ms: number) => void;
}

function clock(): Clock {
  const state: Clock = {
    now: 1_000_000,
    timers: [],
    advance: (ms) => {
      state.now += ms;
      for (const timer of state.timers) {
        if (!timer.stopped && timer.at <= state.now) {
          timer.stopped = true;
          timer.run();
        }
      }
    },
  };
  return state;
}

interface World {
  readonly doc: Y.Doc;
  readonly agent: Library;
  readonly remote: Library;
  readonly me: Member;
  readonly paperId: string;
  readonly history: UndoHistory;
  readonly time: Clock;
  readonly removed: string[];
  readonly states: UndoState[];
  readonly as: (origin: PersonWrite) => Library;
  readonly fromRemote: () => void;
  readonly toRemote: () => void;
}

function world(): World {
  const doc = new Y.Doc();
  const agent = library(doc, "agent");
  const me = value(addMember(agent, { name: "Ezard", color: "#F2B705" }));
  const paperId = value(addPaper(agent, me.id, { csl: { type: "article", title: "Seed" } })).id;
  const remote = library(new Y.Doc(), "remote");
  Y.applyUpdate(remote.doc, Y.encodeStateAsUpdate(doc));
  const time = clock();
  const removed: string[] = [];
  const history = new UndoHistory(doc, {
    now: () => time.now,
    later: (ms, run) => {
      const timer = { at: time.now + ms, run, stopped: false };
      time.timers.push(timer);
      return () => {
        timer.stopped = true;
      };
    },
    removeFile: (sha256) => {
      if (!listPapers(agent).some((paper) => paper.sha256 === sha256)) {
        removed.push(sha256);
      }
      return Promise.resolve();
    },
  });
  const states: UndoState[] = [];
  history.onChange((state) => states.push(state));
  return {
    doc,
    agent,
    remote,
    me,
    paperId,
    history,
    time,
    removed,
    states,
    as: (origin) => withOrigin(agent, origin),
    fromRemote: () => {
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote.doc, Y.encodeStateVector(doc)), syncOrigin);
    },
    toRemote: () => {
      Y.applyUpdate(remote.doc, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(remote.doc)), syncOrigin);
    },
  };
}

function annotate(target: Library, me: Member, paperId: string): string {
  return value(addAnnotation(target, me.id, { paperId, kind: "highlight", page: 1, rects: [[0, 0, 1, 1]], quote, color: "#F2B705" })).id;
}

function titles(target: Library): string[] {
  return listPapers(target)
    .map((paper) => paper.csl.title)
    .sort();
}

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("one action is one step, with its label", () => {
  it("takes back everything one call wrote, as one step", async () => {
    const { history, me, paperId, agent, as } = world();
    await history.record({ kind: "edit", label: "新增註記" }, (origin) => {
      const id = annotate(as(origin), me, paperId);
      value(updateAnnotation(as(origin), id, { comment: "Key result" }));
    });
    expect(history.state).toMatchObject({ undo: "新增註記", redo: null, news: { kind: "done", label: "新增註記" } });
    history.undo();
    expect(listAnnotations(agent, paperId, me.id)).toEqual([]);
    expect(history.state).toMatchObject({ undo: null, redo: "新增註記", news: { kind: "undone", label: "新增註記" } });
  });

  it("undoes newest first and redoes what was undone", async () => {
    const { history, me, paperId, agent, as } = world();
    const id = await history.record({ kind: "edit", label: "新增註記" }, (origin) => annotate(as(origin), me, paperId));
    await history.record({ kind: "edit", label: "刪除註記" }, (origin) => value(removeAnnotation(as(origin), id)));
    expect(history.state.undo).toBe("刪除註記");
    history.undo();
    expect(listAnnotations(agent, paperId, me.id).map((each) => each.id)).toEqual([id]);
    expect(history.state).toMatchObject({ undo: "新增註記", redo: "刪除註記", news: { kind: "undone", label: "刪除註記" } });
    expect(history.state.news?.parts).toContain("annotations");
    history.redo();
    expect(listAnnotations(agent, paperId, me.id)).toEqual([]);
    expect(history.state).toMatchObject({ undo: "刪除註記", redo: null, news: { kind: "redone", label: "刪除註記" } });
  });

  it("joins edits that share a group while nothing else happened, and starts a new step after something else", async () => {
    const { history, me, paperId, agent, as } = world();
    const id = await history.record({ kind: "edit", label: "新增註記" }, (origin) => annotate(as(origin), me, paperId));
    const edit = (comment: string) =>
      history.record({ kind: "edit", label: "修改註記", group: `annotation:${id}`, join: `annotation:${id}` }, (origin) => value(updateAnnotation(as(origin), id, { comment })));
    await edit("a");
    await edit("ab");
    history.undo();
    expect(listAnnotations(agent, paperId, me.id)[0]?.comment).toBe("");
    history.redo();
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    await edit("abc");
    history.undo();
    expect(listAnnotations(agent, paperId, me.id)[0]?.comment).toBe("ab");
    expect(history.state.undo).toBe("新增資料夾");
  });

  it("tells nothing and keeps no step when the call wrote nothing", async () => {
    const { history } = world();
    await history.record({ kind: "edit", label: "新增資料夾" }, () => undefined);
    expect(history.state).toEqual({ undo: null, redo: null, undoStep: null, redoStep: null, news: null });
  });
});

describe("only the person's own writes", () => {
  it("never records agent or sync writes, and an undo leaves them in place", async () => {
    const { history, me, paperId, agent, remote, as, fromRemote } = world();
    await history.record({ kind: "edit", label: "新增註記" }, (origin) => annotate(as(origin), me, paperId));
    value(addPaper(agent, me.id, { csl: { type: "article", title: "By an agent" } }));
    value(addPaper(remote, me.id, { csl: { type: "article", title: "From another device" } }));
    fromRemote();
    history.undo();
    expect(listAnnotations(agent, paperId, me.id)).toEqual([]);
    expect(titles(agent)).toEqual(["By an agent", "From another device", "Seed"]);
    expect(history.state.undo).toBeNull();
    history.undo();
    expect(titles(agent)).toEqual(["By an agent", "From another device", "Seed"]);
  });

  it("keeps another device's later edit of the same field and takes back the rest", async () => {
    const { history, me, paperId, agent, remote, as, fromRemote, toRemote } = world();
    const id = annotate(agent, me, paperId);
    await history.record({ kind: "edit", label: "修改註記" }, (origin) => value(updateAnnotation(as(origin), id, { comment: "mine", color: "#1F3B2D" })));
    toRemote();
    value(updateAnnotation(remote, id, { comment: "theirs" }));
    fromRemote();
    history.undo();
    expect(listAnnotations(agent, paperId, me.id)[0]).toMatchObject({ comment: "theirs", color: "#F2B705" });
  });
});

describe("undoing a review", () => {
  function pendingClaim(target: Library, me: Member, paperId: string) {
    const job = value(startJob(target, me.id, { kind: "extract-claims", paperIds: [paperId] }));
    const [claim] = value(proposeClaims(target, { jobId: job.id, paperId, claims: [{ text: "Agent wording", page: 0, quote }] }));
    if (claim === undefined) {
      throw new Error("No claim proposed");
    }
    return { claim, jobId: job.id };
  }

  it("puts a confirmed claim back to waiting, and a redo confirms it again with the edit", async () => {
    const { history, me, paperId, agent, as } = world();
    const { claim } = pendingClaim(agent, me, paperId);
    await history.record({ kind: "edit", label: "確認論點" }, (origin) => value(verifyClaim(as(origin), claim, me, { text: "My wording" })));
    expect(getClaim(agent, claim.id)).toMatchObject({ state: "verified", text: "My wording" });
    history.undo();
    const back = getClaim(agent, claim.id);
    expect(back).toMatchObject({ state: "pending", text: "Agent wording" });
    expect(back !== undefined && isPendingClaim(back)).toBe(true);
    history.redo();
    expect(getClaim(agent, claim.id)).toMatchObject({ state: "verified", text: "My wording", originalText: "Agent wording" });
  });

  it("leaves claims an agent proposed after the review where they are", async () => {
    const { history, me, paperId, agent, as } = world();
    const { claim, jobId } = pendingClaim(agent, me, paperId);
    await history.record({ kind: "edit", label: "確認論點" }, (origin) => value(verifyClaim(as(origin), claim, me)));
    const [later] = value(proposeClaims(agent, { jobId, paperId, claims: [{ text: "A later claim", page: 0, quote }] }));
    history.undo();
    expect(getClaim(agent, claim.id)?.state).toBe("pending");
    expect(later === undefined ? undefined : getClaim(agent, later.id)?.state).toBe("pending");
  });

  it("does not make waiting a claim another device's member reviewed after this one", async () => {
    const { history, me, paperId, agent, remote, as, fromRemote, toRemote } = world();
    const { claim } = pendingClaim(agent, me, paperId);
    await history.record({ kind: "edit", label: "確認論點" }, (origin) => value(verifyClaim(as(origin), claim, me)));
    toRemote();
    const stored = remote.doc.getMap("claims").get(claim.id);
    if (stored instanceof Y.Map) {
      remote.doc.transact(() => {
        stored.set("review", { state: "rejected", rejectedBy: me.id, rejectedAt: "2026-12-20T01:00:00.000Z", reason: "Not in the paper" });
      });
    }
    fromRemote();
    history.undo();
    expect(getClaim(agent, claim.id)?.state).toBe("rejected");
  });
});

describe("imports", () => {
  it("can be undone for ten seconds after they finish, then are no longer offered", async () => {
    const { history, me, agent, as, time, states } = world();
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    await history.record(
      { kind: "import" },
      (origin) => {
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } }));
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Two" } }));
        return 2;
      },
      (added) => added,
    );
    expect(history.state.undo).toBe("匯入 2 篇論文");
    time.advance(9_999);
    expect(history.state.undo).toBe("匯入 2 篇論文");
    time.advance(1);
    expect(states.at(-1)?.undo).toBe("新增資料夾");
    expect(history.state.undo).toBe("新增資料夾");
    history.undo();
    expect(titles(agent)).toEqual(["One", "Seed", "Two"]);
    expect(listPaperCollections(agent)).toEqual([]);
  });

  it("drops an undone import from redo once its ten seconds pass", async () => {
    const { history, me, agent, as, time } = world();
    await history.record({ kind: "import" }, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } })), () => 1);
    time.advance(5_000);
    history.undo();
    expect(titles(agent)).toEqual(["Seed"]);
    expect(history.state.redo).toBe("匯入 1 篇論文");
    time.advance(5_000);
    expect(history.state.redo).toBeNull();
  });

  it("makes a batch one step whose ten seconds start when its last file finishes", async () => {
    const { history, me, agent, as, time } = world();
    const one = (title: string) =>
      history.record({ kind: "import", batch: "drop-1" }, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title } })), () => 1);
    await one("One");
    time.advance(8_000);
    await one("Two");
    await history.record({ kind: "edit", label: "把論文放進資料夾", join: "drop-1" }, (origin) => value(createPaperCollection(as(origin), me.id, "Dropped")));
    time.advance(8_000);
    expect(history.state.undo).toBe("匯入 2 篇論文");
    history.undo();
    expect(titles(agent)).toEqual(["Seed"]);
    expect(listPaperCollections(agent)).toEqual([]);
    expect(history.state.undo).toBeNull();
  });

  it("is not undone while it is still running, and its later writes stay in its own step", async () => {
    const { history, me, agent, as } = world();
    const gate = deferred();
    const importing = history.record(
      { kind: "import" },
      async (origin) => {
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } }));
        await gate.promise;
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Two" } }));
        return 2;
      },
      (added) => added,
    );
    expect(history.undo()).toMatchObject({ undo: null, ran: false });
    expect(titles(agent)).toEqual(["One", "Seed"]);
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    gate.resolve();
    await importing;
    expect(history.state.undo).toBe("新增資料夾");
    history.undo();
    expect(titles(agent)).toEqual(["One", "Seed", "Two"]);
    expect(history.state.undo).toBe("匯入 2 篇論文");
    history.undo();
    expect(titles(agent)).toEqual(["Seed"]);
  });

  it("removes the PDF files an undone import saved once it can no longer be redone, unless a paper still uses them", async () => {
    const { history, me, agent, as, time, removed } = world();
    await history.record(
      { kind: "import" },
      (origin) => {
        origin.savedNewFile(fileA, 1);
        origin.savedNewFile(fileB, 2);
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" }, sha256: fileA }));
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Two" }, sha256: fileB }));
        return 2;
      },
      (added) => added,
    );
    history.undo();
    value(addPaper(agent, me.id, { csl: { type: "article", title: "Synced copy" }, sha256: fileB }));
    await history.filesRemoved();
    expect(removed).toEqual([]);
    time.advance(10_000);
    await history.filesRemoved();
    expect(removed).toEqual([fileA]);
  });

  it("keeps the PDF files of an import that was not undone", async () => {
    const { history, me, as, time, removed } = world();
    await history.record(
      { kind: "import" },
      (origin) => {
        origin.savedNewFile(fileA, 1);
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" }, sha256: fileA }));
      },
      () => 1,
    );
    time.advance(10_000);
    await history.close();
    expect(removed).toEqual([]);
  });

  it("removes the files of an undone import when the app closes inside the ten seconds", async () => {
    const { history, me, as, removed } = world();
    await history.record(
      { kind: "import" },
      (origin) => {
        origin.savedNewFile(fileA, 1);
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" }, sha256: fileA }));
      },
      () => 1,
    );
    history.undo();
    await history.close();
    expect(removed).toEqual([fileA]);
  });

  it("names an import by the papers it added", () => {
    expect(importLabel(12)).toBe("匯入 12 篇論文");
    expect(importLabel(0)).toBe("匯入 PDF");
  });
});

describe("clearing", () => {
  it("forgets every step after a restore", async () => {
    const { history, me, as, states } = world();
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    history.undo();
    history.clear();
    expect(history.state).toMatchObject({ undo: null, redo: null });
    expect(states.at(-1)).toMatchObject({ undo: null, redo: null });
  });
});

describe("PDF files are removed only for a step undone soon after it finished", () => {
  async function attach(history: UndoHistory, as: (origin: PersonWrite) => Library, me: Member, title: string): Promise<string> {
    return history.record({ kind: "edit", label: "加上 PDF" }, (origin) => {
      origin.savedNewFile(fileA, 1);
      return value(addPaper(as(origin), me.id, { csl: { type: "article", title }, sha256: fileA })).id;
    });
  }

  it("keeps the file of an attach or import that was never undone when a restore clears the history", async () => {
    const { history, me, agent, as, removed } = world();
    const attached = await attach(history, as, me, "Attached");
    await history.record(
      { kind: "import" },
      (origin) => {
        origin.savedNewFile(fileB, 2);
        value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Imported" }, sha256: fileB }));
      },
      () => 1,
    );
    value(removePaper(agent, attached));
    for (const paper of listPapers(agent).filter((each) => each.sha256 === fileB)) {
      value(removePaper(agent, paper.id));
    }
    history.clear();
    await history.close();
    expect(removed).toEqual([]);
  });

  it("keeps the files of an undone step when a restore clears the history", async () => {
    const { history, me, as, removed } = world();
    await attach(history, as, me, "Attached");
    history.undo();
    history.clear();
    await history.close();
    expect(removed).toEqual([]);
  });

  it("keeps the file of an import whose paper was removed some other way before its ten seconds passed", async () => {
    const { history, me, agent, as, time, removed } = world();
    await history.record(
      { kind: "import" },
      (origin) => {
        origin.savedNewFile(fileA, 1);
        return value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" }, sha256: fileA })).id;
      },
      () => 1,
    );
    const paper = listPapers(agent).find((each) => each.sha256 === fileA);
    value(removePaper(agent, paper?.id ?? ""));
    time.advance(10_000);
    await history.close();
    expect(removed).toEqual([]);
  });

  it("removes the file of an attach undone within ten seconds once it can no longer be redone", async () => {
    const { history, me, as, time, removed } = world();
    await attach(history, as, me, "Attached");
    time.advance(9_000);
    history.undo();
    time.advance(60_000);
    await history.filesRemoved();
    expect(removed).toEqual([]);
    expect(history.state.redo).toBe("加上 PDF");
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    await history.filesRemoved();
    expect(removed).toEqual([fileA]);
  });

  it("keeps the file of an attach undone after ten seconds, and only takes the PDF off the paper", async () => {
    const { history, me, agent, as, time, removed } = world();
    await attach(history, as, me, "Attached");
    time.advance(10_001);
    history.undo();
    expect(titles(agent)).toEqual(["Seed"]);
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    await history.close();
    expect(removed).toEqual([]);
  });

  it("keeps the file of an attach undone in time and then redone", async () => {
    const { history, me, as, removed } = world();
    await attach(history, as, me, "Attached");
    history.undo();
    history.redo();
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    await history.close();
    expect(removed).toEqual([]);
  });

  it("asks main to remove with the save it saw, so a later save of the same file keeps it", async () => {
    const doc = new Y.Doc();
    const agent = library(doc, "agent");
    const me = value(addMember(agent, { name: "Ezard", color: "#F2B705" }));
    const asked: [string, number][] = [];
    const history = new UndoHistory(doc, {
      now: () => 0,
      later: () => () => undefined,
      removeFile: (sha256, savedAs) => {
        asked.push([sha256, savedAs]);
        return Promise.resolve();
      },
    });
    await history.record({ kind: "import" }, (origin) => {
      origin.savedNewFile(fileA, 7);
      value(addPaper(withOrigin(agent, origin), me.id, { csl: { type: "article", title: "One" }, sha256: fileA }));
    });
    history.undo();
    await history.close();
    expect(asked).toEqual([[fileA, 7]]);
  });
});

describe("a step under a running import", () => {
  it("is undone without reaching into the import when the step above it has nothing left to undo", async () => {
    const { history, me, agent, as } = world();
    const gate = deferred();
    const importing = history.record({ kind: "import" }, async (origin) => {
      value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } }));
      await gate.promise;
    });
    const folder = await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    value(removePaperCollection(agent, folder.id));
    expect(history.undo()).toMatchObject({ ran: false });
    expect(titles(agent)).toEqual(["One", "Seed"]);
    gate.resolve();
    await importing;
  });
});

describe("the toast's own step", () => {
  it("is undone only while it is still the next step to undo", async () => {
    const { history, me, agent, as } = world();
    await history.record({ kind: "import" }, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } })), () => 1);
    const imported = history.state.undoStep ?? 0;
    expect(history.state.news).toMatchObject({ kind: "done", step: imported });
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    expect(history.undo(imported)).toMatchObject({ ran: false });
    expect(titles(agent)).toEqual(["One", "Seed"]);
    expect(listPaperCollections(agent)).toHaveLength(1);
    const folder = history.state.undoStep ?? 0;
    expect(history.undo(folder)).toMatchObject({ ran: true, redoStep: folder });
    expect(history.redo(folder)).toMatchObject({ ran: true });
  });

  it("undoes its own step or nothing, never the step below when another device overwrote its own", async () => {
    const { history, me, paperId, agent, remote, as, fromRemote, toRemote } = world();
    const id = annotate(agent, me, paperId);
    await history.record({ kind: "import" }, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } })), () => 1);
    await history.record({ kind: "edit", label: "修改註記" }, (origin) => value(updateAnnotation(as(origin), id, { comment: "mine" })));
    const edited = history.state.undoStep ?? 0;
    toRemote();
    value(updateAnnotation(remote, id, { comment: "theirs" }));
    fromRemote();
    expect(history.undo(edited)).toMatchObject({ ran: false });
    expect(titles(agent)).toEqual(["One", "Seed"]);
    expect(listAnnotations(agent, paperId, me.id)[0]).toMatchObject({ comment: "theirs" });
  });

  it("redoes its own step or nothing, never the step below it on the redo side", async () => {
    const { history, me, paperId, agent, remote, as, fromRemote, toRemote } = world();
    const id = annotate(agent, me, paperId);
    await history.record({ kind: "edit", label: "修改註記" }, (origin) => value(updateAnnotation(as(origin), id, { comment: "mine" })));
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    history.undo();
    history.undo();
    expect(history.state.redo).toBe("修改註記");
    const noteStep = history.state.redoStep ?? 0;
    toRemote();
    value(updateAnnotation(remote, id, { comment: "theirs" }));
    fromRemote();
    expect(history.redo(noteStep)).toMatchObject({ ran: false });
    expect(listPaperCollections(agent)).toEqual([]);
    expect(listAnnotations(agent, paperId, me.id)[0]).toMatchObject({ comment: "theirs" });
  });

  it("is not undone once its ten seconds passed", async () => {
    const { history, me, agent, as, time } = world();
    await history.record({ kind: "import" }, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "One" } })), () => 1);
    const imported = history.state.undoStep ?? 0;
    time.advance(10_000);
    expect(history.undo(imported)).toMatchObject({ ran: false });
    expect(titles(agent)).toEqual(["One", "Seed"]);
  });
});

describe("confirming a paper the AI found", () => {
  const found = { kind: "edit", label: "加入找到的論文", whileNewPapersUntouched: true } as const;

  it("is undone while nothing was added to the paper", async () => {
    const { history, me, agent, as } = world();
    await history.record(found, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Found" } })));
    expect(history.state.undo).toBe("加入找到的論文");
    history.undo();
    expect(titles(agent)).toEqual(["Seed"]);
  });

  it("is skipped once something was added to the paper, and the step before it is undone", async () => {
    const { history, me, agent, as } = world();
    await history.record({ kind: "edit", label: "新增資料夾" }, (origin) => value(createPaperCollection(as(origin), me.id, "Reading")));
    const paper = await history.record(found, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Found" } })));
    annotate(agent, me, paper.id);
    expect(history.state.undo).toBe("新增資料夾");
    expect(history.undo()).toMatchObject({ ran: true, news: { kind: "undone", label: "新增資料夾", skipped: ["加入找到的論文"] } });
    expect(titles(agent)).toEqual(["Found", "Seed"]);
    expect(listPaperCollections(agent)).toEqual([]);
  });

  it("says it cannot be undone when nothing is left before it", async () => {
    const { history, me, agent, as } = world();
    const paper = await history.record(found, (origin) => value(addPaper(as(origin), me.id, { csl: { type: "article", title: "Found" } })));
    const folder = value(createPaperCollection(agent, me.id, "Later"));
    value(addToPaperCollection(agent, folder.id, [paper.id]));
    expect(history.state.undo).toBeNull();
    expect(history.undo()).toMatchObject({ ran: false, news: { kind: "skipped", skipped: ["加入找到的論文"] } });
    expect(titles(agent)).toEqual(["Found", "Seed"]);
  });
});
