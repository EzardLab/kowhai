import { describe, expect, it } from "vitest";
import { classifyChannels } from "../shared/classify";
import { claimsChannels } from "../shared/claims";
import { collectionChannel } from "../shared/collections-api";
import { comparisonChannels } from "../shared/comparisons";
import { findPapersChannels } from "../shared/find-papers";
import { importChannels } from "../shared/import-api";
import { paperDetailsChannels } from "../shared/paper-details-api";
import { readingStatusChannel } from "../shared/reading-status-api";
import { readerChannels } from "../shared/reader";
import { reviewChannels } from "../shared/review";
import { summaryChannels } from "../shared/summaries";
import { versionChannels } from "../shared/versions";
import { papersImported, stepPlan } from "./undo-labels";

const bytes = new Uint8Array([37, 80, 68, 70]);

describe("which window calls are undo steps, and what they are called", () => {
  it("names each kind of write in words", () => {
    expect(stepPlan(reviewChannels.confirm, { claimId: "c1" })).toEqual({ kind: "edit", label: "確認論點" });
    expect(stepPlan(reviewChannels.reject, { claimId: "c1", reason: "no" })).toEqual({ kind: "edit", label: "退回論點" });
    expect(stepPlan(summaryChannels.confirm, { summaryId: "s1" })).toEqual({ kind: "edit", label: "確認摘要" });
    expect(stepPlan(readerChannels.removeAnnotation, "a1")).toEqual({ kind: "edit", label: "刪除註記" });
    expect(stepPlan(paperDetailsChannels.edit, { paperId: "p1", edit: {} })).toEqual({ kind: "edit", label: "編輯論文資料" });
    expect(stepPlan(classifyChannels.accept, "s1")).toEqual({ kind: "edit", label: "接受整理建議" });
    expect(stepPlan(findPapersChannels.confirm, "c1")).toEqual({ kind: "edit", label: "加入找到的論文", whileNewPapersUntouched: true });
    expect(stepPlan(comparisonChannels.change, { kind: "confirm", cellId: "x" })).toEqual({ kind: "edit", label: "確認比較表答案" });
    expect(stepPlan(comparisonChannels.change, { kind: "remove-papers", id: "t1", paperIds: ["p1", "p2"] })).toEqual({ kind: "edit", label: "把 2 篇論文移出比較表" });
  });

  it("counts the papers a folder change moves", () => {
    expect(stepPlan(collectionChannel, { kind: "take-out", id: "c1", paperIds: ["p1", "p2", "p3"] })).toEqual({ kind: "edit", label: "把 3 篇論文移出資料夾" });
    expect(stepPlan(collectionChannel, { kind: "add", id: "c1", paperIds: ["p1"] })).toEqual({ kind: "edit", label: "把論文放進資料夾" });
    expect(stepPlan(collectionChannel, { kind: "remove", id: "c1" })).toEqual({ kind: "edit", label: "刪除資料夾" });
  });

  it("joins a dropped PDF and its folder to the drop's batch", () => {
    expect(stepPlan(importChannels.pdf, { fileName: "a.pdf", bytes, orFileName: true, batch: "drop-1" })).toEqual({ kind: "import", batch: "drop-1" });
    expect(stepPlan(collectionChannel, { kind: "add", id: "c1", paperIds: ["p1"], batch: "drop-1" })).toEqual({ kind: "edit", label: "把論文放進資料夾", join: "drop-1" });
    expect(stepPlan(importChannels.pdf, { fileName: "a.pdf", bytes })).toEqual({ kind: "import" });
    expect(stepPlan(importChannels.exportFile, { fileName: "a.bib", text: "" })).toEqual({ kind: "import" });
    expect(stepPlan(importChannels.identifiers, "10.1/x")).toEqual({ kind: "import" });
  });

  it("joins edits to the same annotation", () => {
    expect(stepPlan(readerChannels.updateAnnotation, { id: "a1", change: { comment: "x" } })).toEqual({
      kind: "edit",
      label: "修改註記",
      group: "annotation:a1",
      join: "annotation:a1",
    });
  });

  it("leaves out reads, agent jobs, automatic reading status, restores and anything it cannot read", () => {
    expect(stepPlan(reviewChannels.list, null)).toBeUndefined();
    expect(stepPlan(claimsChannels.extract, "p1")).toBeUndefined();
    expect(stepPlan(summaryChannels.write, "p1")).toBeUndefined();
    expect(stepPlan(readerChannels.openPaper, {})).toBeUndefined();
    expect(stepPlan(versionChannels.restore, "v1")).toBeUndefined();
    expect(stepPlan(readingStatusChannel, { kind: "start", paperId: "p1" })).toBeUndefined();
    expect(stepPlan(readingStatusChannel, { kind: "set", paperId: "p1", status: "read" })).toEqual({ kind: "edit", label: "改閱讀狀態" });
    expect(stepPlan(collectionChannel, { kind: "add" })).toBeUndefined();
  });

  it("counts the papers an import added", () => {
    expect(papersImported({ added: ["A", "B"], repeated: ["C"], problems: [] })).toBe(2);
    expect(papersImported({ ok: true })).toBe(0);
  });
});
