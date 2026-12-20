import type { KeyPress } from "../review/review-keys";
import type { LibraryView } from "./library-view";

export type LibraryKey = "next" | "previous" | "open" | "details" | "search" | "escape";

export interface KeyTarget {
  closest(selector: string): unknown;
}

const reachable = ".library-screen, .app-rail, .app-bar, .folder-column";
const typing = "input, textarea, select, [contenteditable]";
const searchBox = '[data-testid="library-search"]';
const pressable = "button, a, summary";
const paperLine = '[data-testid="library-row"]';
const ownKeys = '[role="menu"], .folder-peek';

export function libraryKey(press: KeyPress): LibraryKey | null {
  if (press.isComposing || press.ctrlKey || press.metaKey || press.altKey) {
    return null;
  }
  switch (press.key) {
    case "j":
    case "ArrowDown":
      return "next";
    case "k":
    case "ArrowUp":
      return "previous";
    case "/":
      return "search";
    case "Escape":
      return "escape";
    default:
      break;
  }
  if (press.repeat) {
    return null;
  }
  if (press.key === "Enter") {
    return "open";
  }
  return press.key === " " ? "details" : null;
}

const within = (target: KeyTarget, selector: string): boolean => target.closest(selector) !== null;

export function keyApplies(key: LibraryKey, target: KeyTarget | null): boolean {
  if (target === null) {
    return true;
  }
  if (!within(target, reachable) || within(target, ownKeys)) {
    return false;
  }
  if (within(target, typing)) {
    return key === "escape" && within(target, searchBox);
  }
  if ((key === "open" || key === "details") && within(target, pressable)) {
    return within(target, paperLine);
  }
  return true;
}

export function moveSelection(ids: readonly string[], selectedId: string | null, step: 1 | -1): string | null {
  const at = selectedId === null ? -1 : ids.indexOf(selectedId);
  const next = at === -1 ? (step === 1 ? 0 : ids.length - 1) : Math.min(Math.max(at + step, 0), ids.length - 1);
  return ids[next] ?? null;
}

export interface KeyState {
  readonly view: LibraryView;
  readonly ids: readonly string[];
  readonly detailsOpen: boolean;
}

export type KeyOutcome =
  | { readonly kind: "view"; readonly view: LibraryView; readonly detailsOpen: boolean }
  | { readonly kind: "open"; readonly paperId: string }
  | { readonly kind: "search" }
  | { readonly kind: "none" };

const none: KeyOutcome = { kind: "none" };

export function keyOutcome(key: LibraryKey, { view, ids, detailsOpen }: KeyState): KeyOutcome {
  const shownId = view.selectedId !== null && ids.includes(view.selectedId) ? view.selectedId : null;
  switch (key) {
    case "next":
    case "previous":
      return ids.length === 0 ? none : { kind: "view", view: { ...view, selectedId: moveSelection(ids, view.selectedId, key === "next" ? 1 : -1) }, detailsOpen };
    case "open":
      return shownId === null ? none : { kind: "open", paperId: shownId };
    case "details":
      return shownId === null ? none : { kind: "view", view, detailsOpen: !detailsOpen };
    case "search":
      return { kind: "search" };
    case "escape":
      if (view.query !== "") {
        return { kind: "view", view: { ...view, query: "" }, detailsOpen };
      }
      return view.selectedId === null ? none : { kind: "view", view: { ...view, selectedId: null }, detailsOpen: true };
  }
}

export interface RowSelection {
  readonly selectedId: string | null;
  readonly detailsOpen: boolean;
}

export function clickRow({ selectedId, detailsOpen }: RowSelection, paperId: string): RowSelection {
  if (paperId === selectedId && detailsOpen) {
    return { selectedId: null, detailsOpen: true };
  }
  return { selectedId: paperId, detailsOpen: true };
}
