import { classifyChannels } from "../shared/classify";
import { collectionChannel, parseCollectionAction, type CollectionAction } from "../shared/collections-api";
import { comparisonChannels, parseComparisonAction, type ComparisonAction } from "../shared/comparisons";
import { findPapersChannels } from "../shared/find-papers";
import { importChannels, isImportReport, parsePdfInput } from "../shared/import-api";
import { paperDetailsChannels } from "../shared/paper-details-api";
import { parseReadingStatusAction, readingStatusChannel } from "../shared/reading-status-api";
import { parseUpdateRequest, readerChannels } from "../shared/reader";
import { reviewChannels } from "../shared/review";
import { summaryChannels } from "../shared/summaries";
import type { StepPlan } from "./undo-history";

const edit = (label: string): StepPlan => ({ kind: "edit", label });

function papers(count: number): string {
  return count === 1 ? "論文" : ` ${String(count)} 篇論文`;
}

function collectionPlan(action: CollectionAction): StepPlan {
  switch (action.kind) {
    case "create":
      return edit("新增資料夾");
    case "rename":
      return edit("重新命名資料夾");
    case "remove":
      return edit("刪除資料夾");
    case "add": {
      const label = `把${papers(action.paperIds.length)}放進資料夾`;
      return action.batch === undefined ? edit(label) : { kind: "edit", label, join: action.batch };
    }
    case "take-out":
      return edit(`把${papers(action.paperIds.length)}移出資料夾`);
  }
}

function comparisonPlan(action: ComparisonAction): StepPlan {
  switch (action.kind) {
    case "create":
      return edit("新增比較表");
    case "rename":
      return edit("重新命名比較表");
    case "remove":
      return edit("刪除比較表");
    case "add-papers":
      return edit(`把${papers(action.paperIds.length)}加進比較表`);
    case "remove-papers":
      return edit(`把${papers(action.paperIds.length)}移出比較表`);
    case "add-question":
      return edit("新增比較問題");
    case "replace-question":
      return edit("修改比較問題");
    case "remove-question":
      return edit("刪除比較問題");
    case "confirm":
      return edit("確認比較表答案");
    case "reject":
      return edit("退回比較表答案");
  }
}

const fixed: ReadonlyMap<string, StepPlan> = new Map([
  [paperDetailsChannels.edit, edit("編輯論文資料")],
  [importChannels.attachPdf, edit("加上 PDF")],
  [importChannels.exportFile, { kind: "import" }],
  [importChannels.identifiers, { kind: "import" }],
  [reviewChannels.confirm, edit("確認論點")],
  [reviewChannels.reject, edit("退回論點")],
  [summaryChannels.confirm, edit("確認摘要")],
  [summaryChannels.reject, edit("退回摘要")],
  [findPapersChannels.confirm, { kind: "edit", label: "加入找到的論文", whileNewPapersUntouched: true }],
  [findPapersChannels.reject, edit("退回找到的論文")],
  [classifyChannels.accept, edit("接受整理建議")],
  [classifyChannels.reject, edit("退回整理建議")],
  [readerChannels.addAnnotation, edit("新增註記")],
  [readerChannels.removeAnnotation, edit("刪除註記")],
]);

export function stepPlan(channel: string, input: unknown): StepPlan | undefined {
  const known = fixed.get(channel);
  if (known !== undefined) {
    return known;
  }
  switch (channel) {
    case collectionChannel: {
      const action = parseCollectionAction(input);
      return action === undefined ? undefined : collectionPlan(action);
    }
    case comparisonChannels.change: {
      const action = parseComparisonAction(input);
      return action === undefined ? undefined : comparisonPlan(action);
    }
    case readingStatusChannel:
      return parseReadingStatusAction(input)?.kind === "set" ? edit("改閱讀狀態") : undefined;
    case importChannels.pdf: {
      const batch = parsePdfInput(input)?.batch;
      return batch === undefined ? { kind: "import" } : { kind: "import", batch };
    }
    case readerChannels.updateAnnotation: {
      const id = parseUpdateRequest(input)?.id;
      return id === undefined ? undefined : { kind: "edit", label: "修改註記", group: `annotation:${id}`, join: `annotation:${id}` };
    }
    default:
      return undefined;
  }
}

export function papersImported(output: unknown): number {
  return isImportReport(output) ? output.added.length : 0;
}
