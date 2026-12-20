import { describe, expect, it } from "vitest";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import type { ComparisonCellView, ComparisonTable } from "../../shared/comparisons";
import type { LibraryPaper } from "../library/papers";
import { cellAt, exportNotice, folderChoices, papersToAdd, waitingLabel } from "./comparison-view";

function cell(id: string, paperId: string, questionId: string, state: ComparisonCellView["state"]): ComparisonCellView {
  return { id, paperId, questionId, text: id, page: 1, quote: "q", quoteCheck: "matched", state };
}

const table: ComparisonTable = {
  id: "t1",
  name: "表",
  rows: [
    { paperId: "p1", title: "One", hasPdf: true },
    { paperId: "p2", title: "Two", hasPdf: false },
  ],
  columns: [{ id: "q1", text: "方法" }],
  answers: [cell("a1", "p1", "q1", "verified")],
  pending: [cell("w1", "p1", "q1", "pending"), cell("w2", "p2", "q1", "pending")],
};

function paper(id: string, title: string): LibraryPaper {
  return { id, title, authors: "", hasPdf: false, tags: [], personCount: 0, agentCount: 0, pendingCount: 0 };
}

const papers = [paper("p1", "One"), paper("p2", "Two"), paper("p3", "Thermal striping"), paper("p4", "Reduced-order models")];

const folders: LibraryCollectionRecord[] = [
  { id: "f1", name: "熱流", paperIds: ["p3"] },
  { id: "f2", name: "模型", parentId: "f1", paperIds: ["p4"] },
];

describe("cellAt", () => {
  it("gives the confirmed answer and the answers that wait for one paper and question", () => {
    expect(cellAt(table, "p1", "q1")).toEqual({ answer: table.answers[0], pending: [table.pending[0]] });
    expect(cellAt(table, "p2", "q1")).toEqual({ answer: undefined, pending: [table.pending[1]] });
    expect(cellAt(table, "p3", "q1")).toEqual({ answer: undefined, pending: [] });
  });
});

describe("papersToAdd", () => {
  it("lists papers not in the table, from the whole library or one folder with its subfolders, narrowed by a search", () => {
    expect(papersToAdd({ papers, collections: folders, table, folderId: null, query: "" }).map((each) => each.id)).toEqual(["p3", "p4"]);
    expect(papersToAdd({ papers, collections: folders, table, folderId: "f1", query: "" }).map((each) => each.id)).toEqual(["p3", "p4"]);
    expect(papersToAdd({ papers, collections: folders, table, folderId: "f2", query: "" }).map((each) => each.id)).toEqual(["p4"]);
    expect(papersToAdd({ papers, collections: folders, table, folderId: null, query: "thermal" }).map((each) => each.id)).toEqual(["p3"]);
  });
});

describe("folderChoices", () => {
  it("names each folder by its path", () => {
    expect(folderChoices(folders)).toEqual([
      { id: "f1", label: "熱流" },
      { id: "f2", label: "熱流 / 模型" },
    ]);
  });
});

describe("waitingLabel and exportNotice", () => {
  it("says how many answers wait and what happened to an export", () => {
    expect(waitingLabel(0)).toBe("");
    expect(waitingLabel(3)).toBe("3 格待確認");
    expect(exportNotice({ kind: "saved", path: "/out/表.csv" })).toBe("已匯出到 /out/表.csv");
    expect(exportNotice({ kind: "cancelled" })).toBeNull();
    expect(exportNotice({ kind: "failed", message: "磁碟滿了" })).toBe("磁碟滿了");
  });
});
