import type { ReviewPaper } from "../../shared/review";
import type { TaskRecord } from "../../shared/tasks";
import { createPendingStore, type PendingStore } from "../reader/pending-store";
import { pendingTotal, reviewProgress } from "../review/review-view";
import type { TaskFilter } from "./tasks-view";

export type TaskPlace =
  | { readonly kind: "folders" }
  | { readonly kind: "found" }
  | { readonly kind: "summaries" }
  | { readonly kind: "paper"; readonly paperId: string }
  | { readonly kind: "tasks"; readonly filter: TaskFilter };

export interface Waiting {
  readonly folders: number;
  readonly found: number;
  readonly summaries: number;
  readonly papers: readonly ReviewPaper[];
}

export const askedPlaces: PendingStore<TaskPlace> = createPendingStore<TaskPlace>();

export const allTasks: TaskPlace = { kind: "tasks", filter: "all" };

export function waitingTotal({ folders, found, summaries, papers }: Waiting): number {
  return folders + found + summaries + pendingTotal(papers);
}

export function papersByProgress(papers: readonly ReviewPaper[]): { readonly waiting: readonly ReviewPaper[]; readonly done: readonly ReviewPaper[] } {
  return {
    waiting: papers.filter((paper) => reviewProgress(paper).pending > 0),
    done: papers.filter((paper) => reviewProgress(paper).pending === 0),
  };
}

function waitingPaper(papers: readonly ReviewPaper[]): TaskPlace | null {
  const [paper] = papersByProgress(papers).waiting;
  return paper === undefined ? null : { kind: "paper", paperId: paper.id };
}

export function firstPlace({ folders, found, summaries, papers }: Waiting): TaskPlace {
  if (folders > 0) {
    return { kind: "folders" };
  }
  if (found > 0) {
    return { kind: "found" };
  }
  return summaries > 0 ? { kind: "summaries" } : (waitingPaper(papers) ?? allTasks);
}

export function placeAfterClaims(waiting: Waiting): TaskPlace | null {
  return waitingPaper(waiting.papers) ?? (waitingTotal(waiting) > 0 ? firstPlace(waiting) : null);
}

export function samePlace(one: TaskPlace, other: TaskPlace): boolean {
  if (one.kind === "paper" && other.kind === "paper") {
    return one.paperId === other.paperId;
  }
  if (one.kind === "tasks" && other.kind === "tasks") {
    return one.filter === other.filter;
  }
  return one.kind === other.kind;
}

export function resultPlace(task: Pick<TaskRecord, "kind" | "paperId">): TaskPlace {
  if (task.kind === "find-papers") {
    return { kind: "found" };
  }
  if (task.kind === "classify") {
    return { kind: "folders" };
  }
  if (task.kind === "summarize") {
    return { kind: "summaries" };
  }
  return task.paperId === undefined ? allTasks : { kind: "paper", paperId: task.paperId };
}
