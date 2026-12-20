import { describe, expect, it } from "vitest";
import type { KeyPress } from "../review/review-keys";
import { clickRow, keyApplies, keyOutcome, libraryKey, moveSelection, type KeyTarget } from "./library-keys";
import type { LibraryView } from "./library-view";

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({ key, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });

const inside =
  (...selectors: readonly string[]): KeyTarget => ({
    closest: (selector) => (selectors.some((wanted) => selector.split(", ").includes(wanted)) ? {} : null),
  });

const view = (query: string, selectedId: string | null): LibraryView => ({ folder: "all", query, selectedId });

describe("libraryKey", () => {
  it("maps j, k, the arrows, Enter, Space, / and Escape", () => {
    expect(["j", "k", "ArrowDown", "ArrowUp", "Enter", " ", "/", "Escape", "x", "J"].map((key) => libraryKey(press(key)))).toEqual([
      "next",
      "previous",
      "next",
      "previous",
      "open",
      "details",
      "search",
      "escape",
      null,
      null,
    ]);
  });

  it("keeps moving while a key is held, but opens and toggles only once", () => {
    expect(libraryKey(press("j", { repeat: true }))).toBe("next");
    expect(libraryKey(press("ArrowUp", { repeat: true }))).toBe("previous");
    expect(libraryKey(press("Enter", { repeat: true }))).toBeNull();
    expect(libraryKey(press(" ", { repeat: true }))).toBeNull();
  });

  it("leaves shortcuts and Chinese input alone", () => {
    expect(libraryKey(press("k", { ctrlKey: true }))).toBeNull();
    expect(libraryKey(press("j", { metaKey: true }))).toBeNull();
    expect(libraryKey(press("ArrowDown", { altKey: true }))).toBeNull();
    expect(libraryKey(press("Enter", { isComposing: true }))).toBeNull();
  });
});

describe("keyApplies", () => {
  it("works when nothing has focus or the focus is in the library, the top bar or the rail", () => {
    expect(keyApplies("next", null)).toBe(true);
    expect(keyApplies("next", inside(".library-screen"))).toBe(true);
    expect(keyApplies("search", inside(".app-rail"))).toBe(true);
    expect(keyApplies("previous", inside(".folder-column"))).toBe(true);
    expect(keyApplies("next", inside(".app-bar", "button"))).toBe(true);
  });

  it("does nothing outside the library, such as in the AI panel", () => {
    expect(keyApplies("next", inside(".agent-panel"))).toBe(false);
  });

  it("does nothing while typing in a field", () => {
    for (const key of ["next", "previous", "open", "details", "search", "escape"] as const) {
      expect(keyApplies(key, inside(".library-screen", "input"))).toBe(false);
      expect(keyApplies(key, inside(".library-screen", "[contenteditable]"))).toBe(false);
    }
  });

  it("lets Escape clear the search box while typing in it", () => {
    expect(keyApplies("escape", inside(".library-screen", "input", '[data-testid="library-search"]'))).toBe(true);
    expect(keyApplies("next", inside(".library-screen", "input", '[data-testid="library-search"]'))).toBe(false);
  });

  it("leaves Enter and Space to a focused button, except a paper's own line", () => {
    expect(keyApplies("open", inside(".library-screen", "button"))).toBe(false);
    expect(keyApplies("details", inside(".app-rail", "button"))).toBe(false);
    expect(keyApplies("open", inside(".library-screen", "button", '[data-testid="library-row"]'))).toBe(true);
    expect(keyApplies("details", inside(".library-screen", "button", '[data-testid="library-row"]'))).toBe(true);
    expect(keyApplies("next", inside(".library-screen", "button"))).toBe(true);
  });

  it("leaves an open menu and the folder popover alone", () => {
    expect(keyApplies("escape", inside(".library-screen", '[role="menu"]'))).toBe(false);
    expect(keyApplies("escape", inside(".folder-column", ".folder-peek"))).toBe(false);
  });
});

describe("moveSelection", () => {
  const ids = ["a", "b", "c"];

  it("starts at the first paper going down and the last going up", () => {
    expect(moveSelection(ids, null, 1)).toBe("a");
    expect(moveSelection(ids, null, -1)).toBe("c");
  });

  it("moves one paper and stops at the ends", () => {
    expect(moveSelection(ids, "a", 1)).toBe("b");
    expect(moveSelection(ids, "b", -1)).toBe("a");
    expect(moveSelection(ids, "c", 1)).toBe("c");
    expect(moveSelection(ids, "a", -1)).toBe("a");
  });

  it("starts again when the selected paper is not in the list", () => {
    expect(moveSelection(ids, "gone", 1)).toBe("a");
  });

  it("has nothing to select in an empty list", () => {
    expect(moveSelection([], "a", 1)).toBeNull();
  });
});

describe("keyOutcome", () => {
  const ids = ["a", "b", "c"];

  it("moves the selection and keeps the details as they were", () => {
    expect(keyOutcome("next", { view: view("", "a"), ids, detailsOpen: false })).toEqual({ kind: "view", view: view("", "b"), detailsOpen: false });
    expect(keyOutcome("previous", { view: view("", null), ids, detailsOpen: true })).toEqual({ kind: "view", view: view("", "c"), detailsOpen: true });
  });

  it("keeps the selection when the search shows no paper", () => {
    expect(keyOutcome("next", { view: view("zzz", "b"), ids: [], detailsOpen: true })).toEqual({ kind: "none" });
  });

  it("opens the selected paper", () => {
    expect(keyOutcome("open", { view: view("", "b"), ids, detailsOpen: true })).toEqual({ kind: "open", paperId: "b" });
  });

  it("opens nothing when no shown paper is selected", () => {
    expect(keyOutcome("open", { view: view("", null), ids, detailsOpen: true })).toEqual({ kind: "none" });
    expect(keyOutcome("open", { view: view("x", "gone"), ids, detailsOpen: true })).toEqual({ kind: "none" });
  });

  it("toggles the selected paper's details", () => {
    expect(keyOutcome("details", { view: view("", "b"), ids, detailsOpen: true })).toEqual({ kind: "view", view: view("", "b"), detailsOpen: false });
    expect(keyOutcome("details", { view: view("", "b"), ids, detailsOpen: false })).toEqual({ kind: "view", view: view("", "b"), detailsOpen: true });
    expect(keyOutcome("details", { view: view("", null), ids, detailsOpen: true })).toEqual({ kind: "none" });
  });

  it("focuses the search box", () => {
    expect(keyOutcome("search", { view: view("", null), ids, detailsOpen: true })).toEqual({ kind: "search" });
  });

  it("clears the search first, then the selection", () => {
    const first = keyOutcome("escape", { view: view("twin", "b"), ids, detailsOpen: false });
    expect(first).toEqual({ kind: "view", view: view("", "b"), detailsOpen: false });
    const second = keyOutcome("escape", { view: view("", "b"), ids, detailsOpen: false });
    expect(second).toEqual({ kind: "view", view: view("", null), detailsOpen: true });
    expect(keyOutcome("escape", { view: view("", null), ids, detailsOpen: true })).toEqual({ kind: "none" });
  });
});

describe("clickRow", () => {
  it("selects another paper with its details open", () => {
    expect(clickRow({ selectedId: "a", detailsOpen: false }, "b")).toEqual({ selectedId: "b", detailsOpen: true });
  });

  it("closes the selected paper when its details are open", () => {
    expect(clickRow({ selectedId: "a", detailsOpen: true }, "a")).toEqual({ selectedId: null, detailsOpen: true });
  });

  it("opens the selected paper's details when they were closed", () => {
    expect(clickRow({ selectedId: "a", detailsOpen: false }, "a")).toEqual({ selectedId: "a", detailsOpen: true });
  });
});
