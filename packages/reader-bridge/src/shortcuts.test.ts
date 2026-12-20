import { describe, expect, it } from "vitest";
import {
  closeTabShortcutLabel,
  isHistoryShortcut,
  isTabShortcut,
  isTypingTarget,
  readerShortcut,
  readingModeShortcutLabel,
  redoShortcutLabels,
  searchShortcutLabel,
  undoShortcutLabels,
} from "./shortcuts";

const key = (code: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }>) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe("readerShortcut", () => {
  it("turns Ctrl+Shift+F on Windows and Linux into reading mode", () => {
    expect(readerShortcut(key("KeyF", { ctrlKey: true, shiftKey: true }), "linux")).toBe("reading-mode");
    expect(readerShortcut(key("KeyF", { ctrlKey: true, shiftKey: true }), "win32")).toBe("reading-mode");
  });

  it("turns ⌘⇧F on macOS into reading mode, and not Ctrl+Shift+F", () => {
    expect(readerShortcut(key("KeyF", { metaKey: true, shiftKey: true }), "darwin")).toBe("reading-mode");
    expect(readerShortcut(key("KeyF", { ctrlKey: true, shiftKey: true }), "darwin")).toBeUndefined();
  });

  it("goes through the tabs with Ctrl+Tab on every system", () => {
    for (const platform of ["darwin", "win32", "linux"]) {
      expect(readerShortcut(key("Tab", { ctrlKey: true }), platform)).toBe("next-tab");
      expect(readerShortcut(key("Tab", { ctrlKey: true, shiftKey: true }), platform)).toBe("previous-tab");
    }
    expect(readerShortcut(key("Tab", {}), "linux")).toBeUndefined();
    expect(readerShortcut(key("Tab", { ctrlKey: true, altKey: true }), "linux")).toBeUndefined();
  });

  it("closes a tab with Ctrl+W, and ⌘W on macOS", () => {
    expect(readerShortcut(key("KeyW", { ctrlKey: true }), "win32")).toBe("close-tab");
    expect(readerShortcut(key("KeyW", { metaKey: true }), "darwin")).toBe("close-tab");
    expect(readerShortcut(key("KeyW", { ctrlKey: true }), "darwin")).toBeUndefined();
    expect(readerShortcut(key("KeyW", { ctrlKey: true, shiftKey: true }), "win32")).toBeUndefined();
    expect([closeTabShortcutLabel("win32"), closeTabShortcutLabel("darwin")]).toEqual(["Ctrl+W", "⌘W"]);
  });

  it("tells the tab shortcuts from reading mode", () => {
    expect(isTabShortcut("next-tab")).toBe(true);
    expect(isTabShortcut("reading-mode")).toBe(false);
    expect(isTabShortcut("search")).toBe(false);
  });

  it("opens search with Ctrl+K, and ⌘K on macOS", () => {
    expect(readerShortcut(key("KeyK", { ctrlKey: true }), "win32")).toBe("search");
    expect(readerShortcut(key("KeyK", { ctrlKey: true }), "linux")).toBe("search");
    expect(readerShortcut(key("KeyK", { metaKey: true }), "darwin")).toBe("search");
    expect(readerShortcut(key("KeyK", { ctrlKey: true }), "darwin")).toBeUndefined();
    expect(readerShortcut(key("KeyK", { ctrlKey: true, shiftKey: true }), "win32")).toBeUndefined();
    expect(readerShortcut(key("KeyK", { ctrlKey: true, altKey: true }), "linux")).toBeUndefined();
    expect(readerShortcut(key("KeyK", {}), "linux")).toBeUndefined();
    expect([searchShortcutLabel("win32"), searchShortcutLabel("darwin")]).toEqual(["Ctrl+K", "⌘K"]);
  });

  it("leaves the reader's own find and other keys alone", () => {
    expect(readerShortcut(key("KeyF", { ctrlKey: true }), "linux")).toBeUndefined();
    expect(readerShortcut(key("KeyF", { ctrlKey: true, shiftKey: true, altKey: true }), "linux")).toBeUndefined();
    expect(readerShortcut(key("KeyF", { ctrlKey: true, metaKey: true, shiftKey: true }), "linux")).toBeUndefined();
    expect(readerShortcut(key("KeyG", { ctrlKey: true, shiftKey: true }), "linux")).toBeUndefined();
    expect(readerShortcut(key("KeyF", { shiftKey: true }), "linux")).toBeUndefined();
  });
});

describe("readingModeShortcutLabel", () => {
  it("names the keys the way each system writes them", () => {
    expect(readingModeShortcutLabel("darwin")).toBe("⌘⇧F");
    expect(readingModeShortcutLabel("win32")).toBe("Ctrl+Shift+F");
    expect(readingModeShortcutLabel("linux")).toBe("Ctrl+Shift+F");
  });

  it("undoes with Ctrl+Z and redoes with Ctrl+Shift+Z or Ctrl+Y on Windows and Linux", () => {
    for (const platform of ["win32", "linux"]) {
      expect(readerShortcut(key("KeyZ", { ctrlKey: true }), platform)).toBe("undo");
      expect(readerShortcut(key("KeyZ", { ctrlKey: true, shiftKey: true }), platform)).toBe("redo");
      expect(readerShortcut(key("KeyY", { ctrlKey: true }), platform)).toBe("redo");
      expect(readerShortcut(key("KeyZ", { ctrlKey: true, altKey: true }), platform)).toBeUndefined();
      expect(readerShortcut(key("KeyZ", {}), platform)).toBeUndefined();
    }
    expect([undoShortcutLabels("win32"), redoShortcutLabels("linux")]).toEqual([["Ctrl+Z"], ["Ctrl+Shift+Z", "Ctrl+Y"]]);
  });

  it("undoes with ⌘Z and redoes with ⌘⇧Z on macOS, where Ctrl+Y is not redo", () => {
    expect(readerShortcut(key("KeyZ", { metaKey: true }), "darwin")).toBe("undo");
    expect(readerShortcut(key("KeyZ", { metaKey: true, shiftKey: true }), "darwin")).toBe("redo");
    expect(readerShortcut(key("KeyZ", { ctrlKey: true }), "darwin")).toBeUndefined();
    expect(readerShortcut(key("KeyY", { ctrlKey: true }), "darwin")).toBeUndefined();
    expect([undoShortcutLabels("darwin"), redoShortcutLabels("darwin")]).toEqual([["⌘Z"], ["⌘⇧Z"]]);
    expect(isHistoryShortcut("undo") && isHistoryShortcut("redo")).toBe(true);
    expect(isHistoryShortcut("search")).toBe(false);
  });

  it("tells a typing field from the rest of the page, also inside the PDF frame", () => {
    expect(isTypingTarget({ tagName: "TEXTAREA", isContentEditable: false })).toBe(true);
    expect(isTypingTarget({ tagName: "input", isContentEditable: false })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: false })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
