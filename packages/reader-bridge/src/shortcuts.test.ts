import { describe, expect, it } from "vitest";
import { readerShortcut, readingModeShortcutLabel } from "./shortcuts";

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
