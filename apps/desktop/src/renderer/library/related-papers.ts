import type { FindPapersReport, FoundRow } from "../../shared/find-papers";

export type RelatedButton = { readonly kind: "ready" } | { readonly kind: "running-here" } | { readonly kind: "disabled"; readonly why: string };

export function relatedButton(input: { readonly paperId: string; readonly runningHere: string | null }): RelatedButton {
  if (input.runningHere === input.paperId) {
    return { kind: "running-here" };
  }
  if (input.runningHere !== null) {
    return { kind: "disabled", why: "AI 正在找另一篇論文的相關論文，請等它完成。" };
  }
  return { kind: "ready" };
}

export function relatedLine(report: FindPapersReport): string {
  if (!report.ok) {
    return report.message;
  }
  if (report.found.length === 0) {
    return "AI 沒有找到相關論文。";
  }
  const proposed = report.found.filter((row) => row.outcome === "proposed").length;
  const inLibrary = report.found.filter((row) => row.outcome === "in-library").length;
  const parts = [...(proposed === 0 ? [] : [`${String(proposed)} 篇新的等你在「任務」確認`]), ...(inLibrary === 0 ? [] : [`${String(inLibrary)} 篇已在書庫`])];
  const found = `AI 找到 ${String(report.found.length)} 篇相關論文`;
  return parts.length === 0 ? `${found}，但沒有新的要確認。` : `${found}：${parts.join("，")}。`;
}

export function inLibraryRows(report: FindPapersReport): readonly FoundRow[] {
  return report.ok ? report.found.filter((row) => row.outcome === "in-library") : [];
}

export interface RelatedState {
  readonly running: string | null;
  readonly reports: ReadonlyMap<string, FindPapersReport>;
  readonly errors: ReadonlyMap<string, string>;
}

export interface RelatedStore {
  readonly get: () => RelatedState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly begin: (paperId: string) => void;
  readonly finish: (paperId: string, report: FindPapersReport) => void;
  readonly fail: (paperId: string, message: string) => void;
}

function without<T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  const next = new Map(map);
  next.delete(key);
  return next;
}

export function createRelatedStore(): RelatedStore {
  let state: RelatedState = { running: null, reports: new Map(), errors: new Map() };
  const listeners = new Set<() => void>();
  const set = (next: RelatedState): void => {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    begin: (paperId) => {
      set({ running: paperId, reports: without(state.reports, paperId), errors: without(state.errors, paperId) });
    },
    finish: (paperId, report) => {
      set({ ...state, running: state.running === paperId ? null : state.running, reports: new Map(state.reports).set(paperId, report) });
    },
    fail: (paperId, message) => {
      set({ ...state, running: state.running === paperId ? null : state.running, errors: new Map(state.errors).set(paperId, message) });
    },
  };
}
