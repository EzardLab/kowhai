import type { StoredPaperResult } from "../../shared/reader";
import { createPendingStore, type PendingStore } from "./pending-store";

export interface PaperOpenRequest {
  readonly paperId: string;
}

export const readerOpens: PendingStore<PaperOpenRequest> = createPendingStore<PaperOpenRequest>();

export function storedPaperNotice(result: Exclude<StoredPaperResult, { readonly kind: "opened" }>): string {
  switch (result.kind) {
    case "no-pdf":
      return `「${result.title}」還沒有 PDF，請開啟它的 PDF 檔。`;
    case "not-here":
      return `「${result.title}」的 PDF 還沒同步到這台電腦。同步完成後再開一次，或直接開啟它的 PDF 檔。`;
    case "unknown":
      return "書庫裡找不到這篇論文。";
  }
}
