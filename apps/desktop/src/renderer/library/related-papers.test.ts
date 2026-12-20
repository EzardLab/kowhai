import { describe, expect, it } from "vitest";
import type { FindPapersReport } from "../../shared/find-papers";
import { createRelatedStore, inLibraryRows, relatedButton, relatedLine } from "./related-papers";

describe("relatedButton", () => {
  it("is ready when no search runs", () => {
    expect(relatedButton({ paperId: "p1", runningHere: null })).toEqual({ kind: "ready" });
  });

  it("shows the running search on its own paper", () => {
    expect(relatedButton({ paperId: "p1", runningHere: "p1" })).toEqual({ kind: "running-here" });
  });

  it("waits for the search on another paper to finish", () => {
    expect(relatedButton({ paperId: "p1", runningHere: "p2" })).toEqual({ kind: "disabled", why: "AI 正在找另一篇論文的相關論文，請等它完成。" });
  });
});

const report: FindPapersReport = {
  ok: true,
  summary: "",
  found: [
    { title: "A", outcome: "proposed" },
    { title: "B", outcome: "proposed" },
    { title: "C", outcome: "in-library", doi: "10.5555/c" },
    { title: "D", outcome: "not-resolved", message: "No record" },
  ],
};

describe("relatedLine", () => {
  it("says how many wait in 任務 and how many are already in the library", () => {
    expect(relatedLine(report)).toBe("AI 找到 4 篇相關論文：2 篇新的等你在「任務」確認，1 篇已在書庫。");
  });

  it("leaves out parts with nothing in them", () => {
    expect(relatedLine({ ok: true, summary: "", found: [{ title: "A", outcome: "proposed" }] })).toBe("AI 找到 1 篇相關論文：1 篇新的等你在「任務」確認。");
    expect(relatedLine({ ok: true, summary: "", found: [{ title: "C", outcome: "in-library" }] })).toBe("AI 找到 1 篇相關論文：1 篇已在書庫。");
    expect(relatedLine({ ok: true, summary: "", found: [{ title: "D", outcome: "not-resolved" }] })).toBe("AI 找到 1 篇相關論文，但沒有新的要確認。");
    expect(relatedLine({ ok: true, summary: "", found: [] })).toBe("AI 沒有找到相關論文。");
  });

  it("passes on a failure message", () => {
    expect(relatedLine({ ok: false, reason: "busy", message: "已經在找論文了。" })).toBe("已經在找論文了。");
  });
});

describe("inLibraryRows", () => {
  it("lists the found papers that are already in the library", () => {
    expect(inLibraryRows(report)).toEqual([{ title: "C", outcome: "in-library", doi: "10.5555/c" }]);
    expect(inLibraryRows({ ok: false, reason: "x", message: "y" })).toEqual([]);
  });
});

describe("createRelatedStore", () => {
  it("keeps the running paper and the last report of each paper across remounts", () => {
    const store = createRelatedStore();
    let calls = 0;
    const stop = store.subscribe(() => {
      calls += 1;
    });
    store.begin("p1");
    expect(store.get()).toMatchObject({ running: "p1" });
    expect(store.get().reports.get("p1")).toBeUndefined();
    store.finish("p1", report);
    expect(store.get().running).toBeNull();
    expect(store.get().reports.get("p1")).toBe(report);
    store.fail("p2", "boom");
    expect(store.get().errors.get("p2")).toBe("boom");
    store.begin("p2");
    expect(store.get().errors.get("p2")).toBeUndefined();
    stop();
    store.finish("p2", report);
    expect(calls).toBe(4);
  });
});
