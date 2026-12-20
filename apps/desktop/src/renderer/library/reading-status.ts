import type { ReadingStatus, ReadingStatusAction } from "../../shared/reading-status-api";
import type { LibraryPaper } from "./papers";

const labels: Readonly<Record<ReadingStatus, string>> = { unread: "未讀", reading: "閱讀中", read: "已讀" };

export const readingChoices: readonly ReadingStatus[] = ["unread", "reading", "read"];

export function readingLabel(status: ReadingStatus): string {
  return labels[status];
}

export function readingOf(paper: LibraryPaper): ReadingStatus {
  return paper.reading ?? "unread";
}

export function onlyUnread(papers: readonly LibraryPaper[], on: boolean): readonly LibraryPaper[] {
  return on ? papers.filter((paper) => readingOf(paper) === "unread") : papers;
}

export function unreadLine(papers: readonly LibraryPaper[]): string {
  const unread = onlyUnread(papers, true).length;
  return unread === 0 ? "沒有未讀的論文" : `${String(unread)} 篇未讀`;
}

export function noMatchLine(query: string, unreadOnly: boolean): string {
  const words = query.trim();
  if (!unreadOnly) {
    return `沒有符合「${words}」的論文。`;
  }
  return words.length === 0 ? "這裡的論文都讀過或正在讀了。" : `沒有符合「${words}」的未讀論文。`;
}

export type ReaderProgress = { readonly kind: "opened" } | { readonly kind: "page"; readonly page: number; readonly pageCount: number };

export interface AutoReadingState {
  readonly setByHand: boolean;
  readonly markedRead: boolean;
}

export function autoReadingAction(paperId: string, progress: ReaderProgress, state: AutoReadingState): ReadingStatusAction | undefined {
  if (state.setByHand) {
    return undefined;
  }
  if (progress.kind === "opened") {
    return { kind: "start", paperId };
  }
  const lastPage = progress.pageCount >= 2 && progress.page >= progress.pageCount - 1;
  return lastPage && !state.markedRead ? { kind: "set", paperId, status: "read" } : undefined;
}

export class HandSetLog {
  #count = 0;
  readonly #last = new Map<string, number>();

  now(): number {
    return this.#count;
  }

  mark(paperId: string): void {
    this.#count += 1;
    this.#last.set(paperId, this.#count);
  }

  setSince(paperId: string, moment: number): boolean {
    return (this.#last.get(paperId) ?? 0) > moment;
  }
}
