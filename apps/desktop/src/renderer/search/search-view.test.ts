import { describe, expect, it } from "vitest";
import type { SearchHit } from "../../shared/search";
import { groupHits, hitKey, hitMeta, orderedHits, searchStatus, searchTarget, stepSelection } from "./search-view";

const snippet = { before: "", match: "twin", after: "" };
const paper: SearchHit = { kind: "paper", paperId: "p1", paperTitle: "Digital twin", field: "authors", snippet };
const highlight: SearchHit = { kind: "highlight", paperId: "p1", paperTitle: "Digital twin", annotationId: "a1", page: 4, snippet };
const note: SearchHit = { kind: "note", paperId: "p2", paperTitle: "Heat transfer", snippet };
const pending: SearchHit = { kind: "claim", paperId: "p1", paperTitle: "Digital twin", claimId: "c1", page: 0, confirmed: false, snippet };
const confirmed: SearchHit = { kind: "claim", paperId: "p1", paperTitle: "Digital twin", claimId: "c2", page: 2, confirmed: true, snippet };
const text: SearchHit = { kind: "pdf-text", paperId: "p2", paperTitle: "Heat transfer", page: 7, snippet };

describe("groupHits", () => {
  it("groups hits by kind in a fixed order and numbers them in that order", () => {
    const groups = groupHits([text, pending, note, paper, highlight, confirmed]);
    expect(groups.map((group) => [group.kind, group.label, group.hits.map((each) => each.index)])).toEqual([
      ["paper", "論文", [0]],
      ["highlight", "標註", [1]],
      ["note", "筆記", [2]],
      ["claim", "AI 論點", [3, 4]],
      ["pdf-text", "PDF 內文", [5]],
    ]);
    expect(orderedHits(groups)).toEqual([paper, highlight, note, pending, confirmed, text]);
  });

  it("leaves out kinds with no hits", () => {
    expect(groupHits([note]).map((group) => group.kind)).toEqual(["note"]);
    expect(groupHits([])).toEqual([]);
  });
});

describe("stepSelection", () => {
  it("moves up and down and wraps around the ends", () => {
    expect(stepSelection(0, 3, 1)).toBe(1);
    expect(stepSelection(2, 3, 1)).toBe(0);
    expect(stepSelection(0, 3, -1)).toBe(2);
    expect(stepSelection(-1, 3, 1)).toBe(0);
    expect(stepSelection(0, 0, 1)).toBe(-1);
  });
});

describe("hitMeta and hitKey", () => {
  it("says where each hit is", () => {
    expect(hitMeta(paper)).toBe("作者 · Digital twin");
    expect(hitMeta({ ...paper, field: "title" })).toBe("標題");
    expect(hitMeta(highlight)).toBe("Digital twin · 第 5 頁");
    expect(hitMeta(note)).toBe("Heat transfer · 筆記");
    expect(hitMeta(pending)).toBe("Digital twin · 第 1 頁");
    expect(hitMeta(text)).toBe("Heat transfer · 第 8 頁");
  });

  it("gives each hit its own key", () => {
    const keys = [paper, highlight, note, pending, confirmed, text, { ...text, page: 8 }].map(hitKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("searchTarget", () => {
  it("opens a paper, jumps to a highlight, a claim's page or a text hit's page, and opens a note", () => {
    expect(searchTarget(paper)).toEqual({ kind: "open", paperId: "p1" });
    expect(searchTarget(highlight)).toEqual({ kind: "jump", jump: { paperId: "p1", paperTitle: "Digital twin", annotationId: "a1", page: 4 } });
    expect(searchTarget(confirmed)).toEqual({ kind: "jump", jump: { paperId: "p1", paperTitle: "Digital twin", page: 2 } });
    expect(searchTarget(text)).toEqual({ kind: "jump", jump: { paperId: "p2", paperTitle: "Heat transfer", page: 7 } });
    expect(searchTarget(note)).toEqual({ kind: "note", paperId: "p2" });
  });
});

describe("searchStatus", () => {
  const base = { query: "twin", hits: 0, searching: false, pdf: { kind: "done", searched: 2, skipped: 0 }, error: null, shortcut: "Ctrl+K" } as const;

  it("explains the keys before anything is typed", () => {
    expect(searchStatus({ ...base, query: "  " })).toBe("搜尋論文、標註、筆記、AI 論點和 PDF 內文。Ctrl+K 隨時打開，↑ ↓ 選擇，Enter 前往，Esc 關閉。");
  });

  it("says what it is still doing, what it could not search and when nothing was found", () => {
    expect(searchStatus({ ...base, searching: true })).toBe("正在搜尋…");
    expect(searchStatus({ ...base, hits: 2, pdf: { kind: "searching" } })).toBe("正在搜尋 PDF 內文…");
    expect(searchStatus(base)).toBe("找不到「twin」。");
    expect(searchStatus({ ...base, hits: 3 })).toBe("");
    expect(searchStatus({ ...base, hits: 3, pdf: { kind: "done", searched: 1, skipped: 2 } })).toBe("有 2 篇論文的 PDF 不在這台電腦上或讀不到文字，沒有搜尋它們的內文。");
    expect(searchStatus({ ...base, pdf: { kind: "failed" } })).toBe("找不到「twin」。PDF 內文搜尋失敗。");
    expect(searchStatus({ ...base, error: "boom" })).toBe("搜尋失敗：boom");
  });
});
