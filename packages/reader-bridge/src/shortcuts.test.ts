import { describe, expect, it } from "vitest";
import { closeTabShortcutLabel, isTabShortcut, readerShortcut, readingModeShortcutLabel, searchShortcutLabel } from "./shortcuts";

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
});
