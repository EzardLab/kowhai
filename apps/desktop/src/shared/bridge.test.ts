import { describe, expect, it } from "vitest";
import { isAgentSelfTestResult, isGoogleAccountStatus, isLibraryChange, isLibraryPapersSnapshot, isSyncOverview, isSyncStatus } from "./bridge";

describe("isAgentSelfTestResult", () => {
  it("accepts both result shapes", () => {
    expect(isAgentSelfTestResult({ ok: true, reply: "OK", claudePath: "/bin/claude" })).toBe(true);
    expect(isAgentSelfTestResult({ ok: false, reason: "timeout", message: "No answer" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isAgentSelfTestResult(null)).toBe(false);
    expect(isAgentSelfTestResult({ ok: true, reply: "OK" })).toBe(false);
    expect(isAgentSelfTestResult({ ok: false, reason: "x" })).toBe(false);
    expect(isAgentSelfTestResult({ ok: "yes", reply: "OK", claudePath: "/" })).toBe(false);
  });
});

const plain = { problem: null, papers: null, uploading: null, foldersWaiting: 0 } as const;
const quiet = { uploading: null, foldersWaiting: 0 } as const;
const paperSummary = { uploaded: 1, downloaded: 0, notUploadedYet: 2, damaged: 0, failed: 1, problem: "drive-full" } as const;

describe("isSyncStatus", () => {
  it("accepts a status", () => {
    expect(isSyncStatus({ mode: "folder", state: "ok", message: "Synced.", deviceId: "a", ...plain })).toBe(true);
    expect(isSyncStatus({ mode: "off", state: "never", message: "", deviceId: "a", ...plain })).toBe(true);
    expect(isSyncStatus({ mode: "drive", state: "failed", message: "x", deviceId: "a", problem: "offline", papers: null, ...quiet })).toBe(true);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "x", deviceId: "a", problem: null, papers: paperSummary, ...quiet })).toBe(true);
    expect(isSyncStatus({ mode: "drive", state: "syncing", message: "", deviceId: "a", problem: null, papers: null, uploading: { done: 3, total: 400 }, foldersWaiting: 360 })).toBe(true);
    expect(isSyncStatus({ mode: "cloud", state: "failed", message: "x", deviceId: "a", problem: "cloud-full", papers: null, ...quiet })).toBe(true);
    expect(isSyncStatus({ mode: "cloud", state: "failed", message: "x", deviceId: "a", problem: "cloud-token", papers: null, ...quiet })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isSyncStatus(null)).toBe(false);
    expect(isSyncStatus({ mode: "dropbox", state: "ok", message: "", deviceId: "a", ...plain })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "done", message: "", deviceId: "a", ...plain })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "ok", deviceId: "a", ...plain })).toBe(false);
    expect(isSyncStatus({ mode: "off", state: "ok", message: "", deviceId: "a" })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "failed", message: "", deviceId: "a", problem: "lost", papers: null, ...quiet })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "", deviceId: "a", problem: null, papers: { ...paperSummary, failed: -1 }, ...quiet })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "", deviceId: "a", problem: null, papers: { ...paperSummary, problem: "lost" }, ...quiet })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "syncing", message: "", deviceId: "a", problem: null, papers: null, uploading: { done: 5, total: 4 }, foldersWaiting: 0 })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "syncing", message: "", deviceId: "a", problem: null, papers: null, uploading: { done: 1 }, foldersWaiting: 0 })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "", deviceId: "a", problem: null, papers: null, uploading: null, foldersWaiting: -1 })).toBe(false);
    expect(isSyncStatus({ mode: "drive", state: "ok", message: "", deviceId: "a", problem: null, papers: null })).toBe(false);
  });
});

describe("isGoogleAccountStatus", () => {
  it("accepts every state", () => {
    for (const state of ["unavailable", "signed-out", "signing-in", "signed-in"]) {
      expect(isGoogleAccountStatus({ state, message: "", email: "" })).toBe(true);
    }
  });

  it("rejects anything else", () => {
    expect(isGoogleAccountStatus({ state: "maybe", message: "", email: "" })).toBe(false);
    expect(isGoogleAccountStatus({ state: "signed-in" })).toBe(false);
    expect(isGoogleAccountStatus({ state: "signed-in", message: "" })).toBe(false);
    expect(isGoogleAccountStatus(undefined)).toBe(false);
  });
});

describe("isLibraryChange", () => {
  it("accepts a change from this computer or from sync", () => {
    expect(isLibraryChange({ origin: "local", parts: ["papers"] })).toBe(true);
    expect(isLibraryChange({ origin: "sync", parts: [] })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isLibraryChange(null)).toBe(false);
    expect(isLibraryChange({ origin: "drive", parts: [] })).toBe(false);
    expect(isLibraryChange({ origin: "local", parts: [1] })).toBe(false);
    expect(isLibraryChange({ origin: "local" })).toBe(false);
  });
});

describe("isLibraryPapersSnapshot", () => {
  const paper = { id: "p1", csl: { type: "article-journal", title: "A" }, hasPdf: true, doi: "10.1000/a" };

  it("accepts papers with their notes and AI items", () => {
    expect(isLibraryPapersSnapshot({ papers: [paper], annotations: [{ paperId: "p1" }], claims: [{ paperId: "p1", state: "pending" }], collections: [{ id: "c1", name: "Fluids", paperIds: ["p1"] }, { id: "c2", name: "Striping", parentId: "c1", paperIds: [] }] })).toBe(true);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [], claims: [], collections: [] })).toBe(true);
  });

  it("accepts each reading status and refuses others", () => {
    const list = (reading: unknown) => ({ papers: [{ ...paper, reading }], annotations: [], claims: [], collections: [] });
    expect(["reading", "read", "unread", undefined, "skimmed", 1].map((each) => isLibraryPapersSnapshot(list(each)))).toEqual([true, true, true, true, false, false]);
  });

  it("refuses anything else", () => {
    expect(isLibraryPapersSnapshot(null)).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [paper], annotations: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [{ id: "p1", csl: { type: "article" } }], annotations: [], claims: [], collections: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [{ ...paper, hasPdf: "yes" }], annotations: [], claims: [], collections: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [{ ...paper, doi: 7 }], annotations: [], claims: [], collections: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [{}], claims: [], collections: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [], claims: [{ paperId: "p1", state: "maybe" }], collections: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [], claims: [] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [], claims: [], collections: [{ id: "c1", name: "Fluids", paperIds: [1] }] })).toBe(false);
    expect(isLibraryPapersSnapshot({ papers: [], annotations: [], claims: [], collections: [{ id: "c1", name: "Fluids", parentId: 2, paperIds: [] }] })).toBe(false);
  });
});

describe("isSyncOverview", () => {
  const status = { mode: "folder", state: "ok", message: "Synced.", deviceId: "device", problem: null, papers: null, uploading: null, foldersWaiting: 0 };

  it("accepts an overview with or without times", () => {
    expect(isSyncOverview({ status, autoSync: true, lastSyncedAt: 1_000, nextSyncAt: 61_000, failuresInARow: 0 })).toBe(true);
    expect(isSyncOverview({ status, autoSync: false, lastSyncedAt: null, nextSyncAt: null, failuresInARow: 3 })).toBe(true);
  });

  it("rejects a bad status, time or failure count", () => {
    expect(isSyncOverview(null)).toBe(false);
    expect(isSyncOverview({ status: {}, autoSync: true, lastSyncedAt: null, nextSyncAt: null, failuresInARow: 0 })).toBe(false);
    expect(isSyncOverview({ status, autoSync: "yes", lastSyncedAt: null, nextSyncAt: null, failuresInARow: 0 })).toBe(false);
    expect(isSyncOverview({ status, autoSync: true, lastSyncedAt: "now", nextSyncAt: null, failuresInARow: 0 })).toBe(false);
    expect(isSyncOverview({ status, autoSync: true, lastSyncedAt: null, nextSyncAt: Number.NaN, failuresInARow: 0 })).toBe(false);
    expect(isSyncOverview({ status, autoSync: true, lastSyncedAt: null, nextSyncAt: null, failuresInARow: -1 })).toBe(false);
  });
});
